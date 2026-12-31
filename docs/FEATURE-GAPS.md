# Telepathy compared with WhatsApp

State on 25 December 2026. "Server" means it can't be done well with a static site and direct device-to-device links.

## Built without a server

Screen sharing from voice calls, files up to 500 MB that resume, introductions, group chats and calls, and status updates.

Their limits:

- A group message reaches a member only while you are both online; yours waits and sends later.
- Groups hold 8 people and group calls 4, because everyone sends to everyone.
- Everyone has to be online when a group is made, and members can't be added afterwards.
- Group messages have no reactions, editing or delete-for-everyone, and ticks mean sent or reached everyone.
- A transfer resumes only if the receiving app stayed open.
- A group call can be joined only while it rings.
- In Internet only (the default), two devices on the same Wi-Fi connect only if the router allows reaching its own internet address.
- Local only still uses public servers to find each other; only traffic between the devices stays local.
- Someone approved back on a new device gets text history only, and isn't returned to their old groups.
- A blocked person on a new device looks like a stranger; decline their request.

## Needs a server

| Feature | Why |
|---|---|
| Notifications while the app is closed | Push service |
| Delivery while the other person is offline | Message storage |
| Calls that ring a closed app | Push service |
| Large groups and group calls | Relay for media |
| Multiple devices on one account | Account and sync service |
| Connections on restrictive networks | TURN relay (users can add their own in Settings) |

## Design and theme

- No high-contrast theme.
- Matching features still take space on Home although matching isn't live.
- No full keyboard and screen-reader pass has been done.

## Not yet verified on real hardware

Connecting two separate devices, call audio and video, voice recording, camera and speaker switching, screen sharing, group calls, automatic reconnect after a phone sleeps, and system notifications.
