// /e/<id> pages: wire up Save, Share and the report form.
import { $, initChrome, bindEventActions } from "./ui.js";

initChrome();
const art = $("article.event");
if (art) bindEventActions(art.parentElement);
