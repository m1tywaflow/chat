use std::io::Cursor;

use image::codecs::{
    jpeg::{JpegDecoder, JpegEncoder},
    png::PngDecoder,
};
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageFormat, ImageResult, Limits};
use wasm_bindgen::prelude::*;

const MAX_FILE_BYTES: usize = 16 * 1024 * 1024;
const MAX_PIXELS: u64 = 24_000_000;
const MAX_SIDE: u32 = 1920;
const JPEG_QUALITY: u8 = 84;

#[wasm_bindgen]
pub fn compress_photo(bytes: &[u8]) -> Option<Vec<u8>> {
    if bytes.len() > MAX_FILE_BYTES {
        return None;
    }

    match image::guess_format(bytes).ok()? {
        ImageFormat::Jpeg => compress(JpegDecoder::new(Cursor::new(bytes)).ok()?, bytes.len()),
        ImageFormat::Png => {
            let decoder = PngDecoder::with_limits(Cursor::new(bytes), decoder_limits()).ok()?;
            if decoder.is_apng().ok()? {
                return None;
            }
            compress(decoder, bytes.len())
        }
        _ => return None,
    }
    .ok()
    .flatten()
}

fn decoder_limits() -> Limits {
    let mut limits = Limits::default();
    limits.max_image_width = Some(12_000);
    limits.max_image_height = Some(12_000);
    limits.max_alloc = Some(128 * 1024 * 1024);
    limits
}

fn compress(mut decoder: impl ImageDecoder, input_size: usize) -> ImageResult<Option<Vec<u8>>> {
    let (width, height) = decoder.dimensions();
    if u64::from(width) * u64::from(height) > MAX_PIXELS || decoder.color_type().has_alpha() {
        return Ok(None);
    }
    decoder.set_limits(decoder_limits())?;
    let profile = decoder.icc_profile()?;
    // Keep originals with profiles that are incompatible with RGB JPEG output.
    if profile.as_ref().is_some_and(|icc| icc.get(16..20) != Some(b"RGB ")) {
        return Ok(None);
    }

    let orientation = decoder.orientation()?;
    let photo = DynamicImage::from_decoder(decoder)?;
    let mut photo = if width.max(height) > MAX_SIDE {
        photo.resize(MAX_SIDE, MAX_SIDE, image::imageops::FilterType::Triangle)
    } else {
        photo
    };
    photo.apply_orientation(orientation);

    let mut output = Vec::new();
    let mut encoder = JpegEncoder::new_with_quality(&mut output, JPEG_QUALITY);
    if let Some(icc) = profile {
        encoder.set_icc_profile(icc).map_err(image::ImageError::Unsupported)?;
    }
    encoder.encode_image(&photo.into_rgb8())?;

    Ok((output.len() <= input_size * 9 / 10).then_some(output))
}
