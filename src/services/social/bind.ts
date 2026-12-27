/** Routes the newer kinds of traffic on a connection. Called once per connection. */
import { db } from "@/services/storage/db";
import { onGroupCallSignal } from "@/services/calls/groupCall";
import { raiseAlert } from "@/services/alerts/alerts";
import { onAddMessage } from "@/services/contacts/addContact";
import { remember } from "@/services/contacts/contacts";
import { receiveHistory } from "@/services/contacts/history";
import { receiveStatus, sendMyStatuses } from "./status";
import { deliverTo, receiveSocial } from "./groups";
import type { WebRTCService } from "@/services/webrtc/WebRTCService";

export async function bindSocial(conversationId: string, service: WebRTCService) {
  const contact = () => db.contacts.where("conversationId").equals(conversationId).first();
  service.ext.on(async (body) => {
    // The one thing accepted from someone who isn't a contact yet.
    if (body.type === "add-ask" || body.type === "add-yes") return onAddMessage(conversationId, body, service, remember);
    // Everything else is only accepted from a saved contact.
    const from = await contact();
    if (!from) return;
    if (body.type === "history") await receiveHistory(conversationId, body);
    else if (body.type === "status" || body.type === "status-remove") await receiveStatus(from.id, body);
    else if (body.type === "gcall") await onGroupCallSignal(from.id, body, service);
    else {
      // An unsaved group message isn't acknowledged, so it is sent again.
      await receiveSocial(from, conversationId, body, service).catch(() =>
        raiseAlert({ conversationId, text: "Couldn't save something they sent. Free up space." }),
      );
    }
  });
  const me = await contact();
  if (!me) return;
  await sendMyStatuses(service);
  await deliverTo(me.id, service);
}
