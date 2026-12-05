// Shop-counter cards: a sheet of ten 3.5 x 2 in cards whose QR code opens the submit page.
/* global qrcode */
import { $, initChrome } from "./ui.js";

initChrome();
const qr = qrcode(0, "M");
qr.addData("https://motocal.co/submit?src=card");
qr.make();
const svg = qr.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
const card = `<div class="qr-card">
  <div class="qc-text">
    <p class="qc-brand"><img src="/img/logo-160.png" alt="" width="22" height="31"> Moto Cal</p>
    <p class="qc-pitch">Throwing a run, a swap or a parking-lot show? Scan to put it on the calendar.</p>
    <p class="qc-url">See what's on at <b>motocal.co</b></p>
  </div>
  <div class="qc-code">${svg}</div>
</div>`;
$("#sheet").innerHTML = card.repeat(10);
$("#print").addEventListener("click", () => window.print());
