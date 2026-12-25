# Telepathy compared with WhatsApp

State on 25 December 2026. "Server" means it can't be done well with a static site and direct device-to-device links.

## Possible without a server, not built yet

| Feature | Effort |
|---|---|
| Read receipts, with an off switch | Small |
| Edit a sent message | Small |
| Forward a message | Small |
| Rename, pin, mute and archive chats | Small |
| Ringtone and vibration for incoming calls | Small |
| Screen sharing from a voice call (works in video calls only) | Small |
| Starred messages, and search across all chats | Small to medium |
| Share a contact so two of your contacts connect to each other | Medium |
| Installable app that opens offline | Medium |
| Wallpapers, accent colours, font size | Small to medium |
| Resume interrupted file transfers, files over 50 MB | Medium to large |
| Small group chats and calls, as a direct mesh | Large |
| Status updates to online contacts | Medium |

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

- One accent colour. Offer a few, plus a high-contrast option.
- Matching features still take space on Home although matching isn't live.
- "Coming soon" rows in Settings add clutter.
- No first-run guide.
- Call screen has no minimise, so you can't read the chat during a call.
- No full keyboard and screen-reader pass has been done.

## Not yet verified on real hardware

Connecting two separate devices, call audio and video, voice recording, camera and speaker switching, screen sharing, automatic reconnect after a phone sleeps, and system notifications.
