// Source for /js/botid.js (Vercel BotID invisible bot check).
// Rebuild after changing: npm run build:botid
import { initBotId } from "botid/client/core";

initBotId({
  protect: [{ path: "/api/contact", method: "POST" }],
});
