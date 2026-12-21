use std::{env, error::Error, fs, path::Path};
use windows::{
    core::HSTRING,
    Media::{
        Editing::MediaClip,
        MediaProperties::{MediaEncodingProfile, VideoEncodingQuality},
        Transcoding::MediaTranscoder,
    },
    Storage::{
        FileProperties::{ThumbnailMode, ThumbnailType, VideoOrientation},
        StorageFile,
        Streams::DataReader,
    },
    Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
};

type Result<T> = std::result::Result<T, Box<dyn Error>>;

fn storage_file(path: &Path) -> Result<StorageFile> {
    Ok(StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_os_str()))?.join()?)
}

fn save_poster(source: &StorageFile, output: &Path) -> Result<()> {
    let image = source
        .GetThumbnailAsyncOverloadDefaultOptions(ThumbnailMode::SingleItem, 480)?
        .join()?;
    let size = image.Size()?;
    if image.Type()? != ThumbnailType::Image || size == 0 || size > 1_048_576 {
        return Err("unsupported thumbnail size".into());
    }
    let reader = DataReader::CreateDataReader(&image)?;
    if reader.LoadAsync(size as u32)?.join()? != size as u32 {
        return Err("incomplete thumbnail".into());
    }
    let mut bytes = vec![0; size as usize];
    reader.ReadBytes(&mut bytes)?;
    fs::write(output, bytes)?;
    Ok(())
}

fn compress(source: &StorageFile, input: &Path, output: &Path) -> Result<()> {
    let file_size = fs::metadata(input)?.len();
    let properties = source.Properties()?.GetVideoPropertiesAsync()?.join()?;
    let duration = properties.Duration()?.Duration as f64 / 10_000_000.0;
    if !(1.0..=120.0).contains(&duration) || properties.Orientation()? != VideoOrientation::Normal {
        return Ok(());
    }

    let original = MediaEncodingProfile::CreateFromFileAsync(source)?.join()?;
    let video = original.Video()?;
    let (width, height) = (video.Width()?, video.Height()?);
    let pixel_aspect = video.PixelAspectRatio()?;
    if width < 16
        || height < 16
        || width.max(height) > 4096
        || pixel_aspect.Numerator()? != pixel_aspect.Denominator()?
    {
        return Ok(());
    }

    // Leave room for AAC and muxing overhead, and skip clips already at a low bitrate.
    let scale = (1280.0 / f64::from(width.max(height)))
        .min(720.0 / f64::from(width.min(height)))
        .min(1.0);
    let target_width = (f64::from(width) * scale) as u32 & !1;
    let target_height = (f64::from(height) * scale) as u32 & !1;
    let bitrate = ((u64::from(target_width) * u64::from(target_height) * 3) as u32)
        .clamp(400_000, 2_500_000);
    let rate = file_size as f64 * 8.0 / duration;
    if rate < f64::from(bitrate + 160_000) * 1.4 {
        return Ok(());
    }
    let audio_tracks = MediaClip::CreateFromFileAsync(source)?
        .join()?
        .EmbeddedAudioTracks()?
        .Size()?;
    // The preset transcodes a single audio track. Keep multitrack files intact.
    if audio_tracks > 1 {
        return Ok(());
    }
    let profile = MediaEncodingProfile::CreateMp4(VideoEncodingQuality::HD720p)?;
    let target_video = profile.Video()?;
    target_video.SetWidth(target_width)?;
    target_video.SetHeight(target_height)?;
    target_video.SetBitrate(bitrate)?;
    let source_rate = video.FrameRate()?;
    let numerator = source_rate.Numerator()?;
    let denominator = source_rate.Denominator()?;
    if numerator > 0 && denominator > 0 && f64::from(numerator) / f64::from(denominator) < 30.0 {
        let target_rate = target_video.FrameRate()?;
        target_rate.SetNumerator(numerator)?;
        target_rate.SetDenominator(denominator)?;
    }
    profile.SetVideo(&target_video)?;

    fs::File::create_new(output)?;
    let target = storage_file(output)?;
    let transcoder = MediaTranscoder::new()?;
    transcoder.SetHardwareAccelerationEnabled(true)?;
    let prepared = transcoder.PrepareFileTranscodeAsync(source, &target, &profile)?.join()?;
    if !prepared.CanTranscode()? {
        return Err("Windows could not transcode this video".into());
    }
    prepared.TranscodeAsync()?.join()?;
    let output_audio_tracks = MediaClip::CreateFromFileAsync(&target)?
        .join()?
        .EmbeddedAudioTracks()?
        .Size()?;
    let output_properties = target.Properties()?.GetVideoPropertiesAsync()?.join()?;
    let output_duration = output_properties.Duration()?.Duration as f64 / 10_000_000.0;
    if (duration - output_duration).abs() > 0.3 || audio_tracks != output_audio_tracks {
        return Err("output duration or audio track differs from source".into());
    }
    Ok(())
}

fn run() -> Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    let [mode, input, output] = args.as_slice() else {
        return Err("expected mode, input and output".into());
    };
    let input = Path::new(input);
    let output = Path::new(output);
    let source = storage_file(input)?;
    match mode.to_str() {
        Some("poster") => save_poster(&source, output),
        Some("compress") => compress(&source, input, output),
        _ => Err("unknown preparation mode".into()),
    }
}

fn main() -> Result<()> {
    unsafe { RoInitialize(RO_INIT_MULTITHREADED)? };
    let result = run();
    unsafe { RoUninitialize() };
    result
}
