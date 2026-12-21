# Joevix privacy policy

Joevix keeps your settings on your device. It changes how pages look on your screen and makes
no network requests. If you turn on **Sync themes**, your browser's own sync service may copy
your custom themes to your other devices.

## What is stored

In `chrome.storage.local`, on this device only:

| Key               | Contents                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `joevix:meta`     | Schema version number                                                                                            |
| `joevix:settings` | "Turn off everywhere" flag, onboarding flag, default theme id, layout and spacing preferences, theme sync opt-in |
| `joevix:themes`   | Themes you created (six colors and five font values each)                                                        |
| `joevix:sites`    | Per-site settings: site hostname, theme id, section order, hidden sections, layout, width, font size, adapter id |
| `joevix:sync`     | Timestamp of the newest synced theme snapshot and the last sync error, if any                                    |
| `joevix:log`      | Local diagnostic ring buffer: up to 100 events from 30 days, each with event kind, time, origin, and adapter id  |

The diagnostic log records adapter detection, apply and injection failures, and storage or
quota errors. It stores metadata only: no page text, paths, query strings, or adapter labels.

In `chrome.storage.sync`, **only when you turn on Sync themes**:

| Key             | Contents                                                                                             |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `joevix:themes` | A `{ schemaVersion, updatedAt, themes }` snapshot with your custom themes only, capped at 7600 bytes |

Built-in themes, sites, settings, and page data are never written to sync storage. Turning Sync
themes off stops publishing and ignores incoming snapshots. Importing a backup never turns sync
on.

## What is not stored

- Page text, including lyrics
- Browsing history or visit timestamps
- Cookies, form fields, or passwords
- Page paths, URLs, or content in the diagnostic log (only the origin, adapter id, time, and event kind)
- Any identifier, account, or device fingerprint

## What leaves the device

Joevix itself sends nothing. The only data that can leave this device is your custom themes,
and only after you turn on Sync themes: they go to the browser's own sync storage, which the
browser may replicate across your signed-in devices under its own terms. Sites, settings, and
page data never go there. Without that opt-in, nothing leaves the device.

The extension contains no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, or beacon
calls, and no remote code, fonts, or images. The generated CSS cannot contain `url()`,
`@import`, or `attr()`. Extension pages enforce Trusted Types and a strict CSP with
`connect-src 'none'`.

## Permissions

- `storage` — save your settings, the local diagnostic log, and, if you opt in, the custom-theme
  sync snapshot.
- `activeTab` — let the popup talk to the page you just opened it on.
- `scripting` — inject the styling script into a page you enabled.

Site access is an optional host permission granted one origin at a time, when you turn Joevix on
for that site. It can be revoked at any time from the browser's extension settings or with
**Delete all my data**.

## Diagnostics

**Copy diagnostics** writes a short report to the clipboard: version, site, adapter id and
version, section counts, and the labels of sections that did not match. It contains adapter
labels and no page text. It is never sent anywhere.

Joevix also keeps a local diagnostic log (A09) of recent adapter and failure events: up to 100
entries (events older than 30 days are dropped), each with an event kind (`detect`, `apply`,
`inject`, `storage`, or `quota`), a timestamp, the page origin, and the adapter id when one
applies. It contains no page text, paths, query strings, or adapter labels and never leaves the
device. **Options → Data and privacy** exports it as JSON or plain text and can clear it.

## Deleting your data

**Options → Data and privacy → Delete all my data** clears local storage (including the
diagnostic log), removes the synced custom-theme snapshot when sync is reachable, revokes every
optional host permission, and unregisters all content scripts.
