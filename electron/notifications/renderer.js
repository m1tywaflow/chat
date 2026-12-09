const toast = document.getElementById("toast");
const open = document.getElementById("open");
const dismiss = document.getElementById("dismiss");
const avatar = document.getElementById("avatar");
const initial = document.getElementById("initial");
const sender = document.getElementById("sender");
const message = document.getElementById("message");
const sound = document.getElementById("sound");

avatar.addEventListener("load", () => { avatar.hidden = false; });
avatar.addEventListener("error", () => { avatar.hidden = true; });
sound.volume = 0.3;

window.desktopToast.onRender((data) => {
  const title = data.title || "New message";
  sender.textContent = title;
  initial.textContent = Array.from(title)[0]?.toLocaleUpperCase() ?? "?";
  message.textContent = data.body || "New message";
  if (data.avatar !== avatar.getAttribute("src")) {
    avatar.hidden = true;
    if (data.avatar) avatar.src = data.avatar;
    else avatar.removeAttribute("src");
  }
  sound.currentTime = 0;
  sound.play().catch(() => {});
});

open.addEventListener("click", () => window.desktopToast.act("open"));
dismiss.addEventListener("click", () => window.desktopToast.act("dismiss"));
toast.addEventListener("mouseenter", () => window.desktopToast.act("enter"));
toast.addEventListener("mouseleave", () => window.desktopToast.act("leave"));
