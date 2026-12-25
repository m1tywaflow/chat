let selected = null;
let selectedCard = null;
const grid = document.getElementById("grid");
const shareBtn = document.getElementById("share");
const audio = document.getElementById("audio");

function send(payload) {
  window.screenPicker.choose(payload);
}

function confirmChoice() {
  if (selected) send({ id: selected, audio: audio.checked });
}

function select(card, id) {
  if (selectedCard) selectedCard.classList.remove("sel");
  selectedCard = card;
  selected = id;
  card.classList.add("sel");
  shareBtn.disabled = false;
}

window.screenPicker.onItems(function (data) {
  if (data.canShareAudio) document.getElementById("audioLabel").classList.remove("hidden");
  data.items.forEach(function (item) {
    const card = document.createElement("div");
    card.className = "card";

    const thumb = document.createElement("img");
    thumb.className = "t";
    thumb.src = item.thumb;

    const name = document.createElement("div");
    name.className = "name";
    if (item.icon) {
      const icon = document.createElement("img");
      icon.src = item.icon;
      name.appendChild(icon);
    }
    const text = document.createElement("span");
    text.textContent = item.name;
    name.appendChild(text);

    card.appendChild(thumb);
    card.appendChild(name);
    card.addEventListener("click", function () { select(card, item.id); });
    card.addEventListener("dblclick", function () { select(card, item.id); confirmChoice(); });
    grid.appendChild(card);
  });
});

document.getElementById("cancel").addEventListener("click", function () { send(null); });
shareBtn.addEventListener("click", confirmChoice);
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape") send(null);
  if (e.key === "Enter") confirmChoice();
});
