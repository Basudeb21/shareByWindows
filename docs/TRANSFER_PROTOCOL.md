# ShareBy file transfer protocol (v1)

Plain HTTP/1.1 on the ShareBy port (**47621**, the same server that handles
`/connection/*`). No TLS, LAN only. Anything that can speak HTTP can implement
it, so the Android/iOS app can send **to** the desktop app and receive **from**
it with the same four endpoints.

The reference implementation is `src/main/transfer/engine.js` (pure Node.js).

## Prerequisites (already in the app)

1. **Discovery** - mDNS service type `_shareby._tcp`, port 47621, TXT record
   `deviceId`, `deviceName`, `platform`, `deviceType`, `ip`.
   A phone should advertise `platform: "android"` (or `"ios"`) and
   `deviceType: "Phone"`.
2. **Connection** - `/connection/request` -> user accepts -> both sides hold a
   `connected` entry for the other device (`deviceId` + IP).

A device may only send to a peer it is connected to, and a receiver only
accepts transfers from `(senderId, source IP)` pairs it has connected. Anything
else gets `403`.

## Sending

All requests after the offer carry the header `X-Sender-Id: <your deviceId>`.

### 1. Offer

```
POST /transfer/offer
Content-Type: application/json

{
  "version": 1,
  "transferId": "3f0c9a52-...-uuid",     // 8-64 chars [A-Za-z0-9-], unique per batch
  "senderId": "<your deviceId>",
  "senderName": "Pixel 8",
  "name": "Holiday (12 files)",          // optional label for the receiver's UI
  "totalBytes": 48211200,                // informational; receiver recomputes
  "files": [
    { "index": 0, "relativePath": "Holiday/day1/img1.jpg", "size": 3145728 },
    { "index": 1, "relativePath": "notes.txt",              "size": 412 }
  ]
}
```

* `index` must equal the position in the array (0, 1, 2, ...).
* `relativePath` uses `/` (or `\`). A folder is expressed by a shared first
  segment; the receiver recreates the tree. Single files use just the name.
* `size` is exact, in bytes. Empty files (`0`) are allowed.
* Limits: 100,000 files, 32 MB manifest, 64 path segments, 4096 chars.

`200 {"accepted": true, "protocolVersion": 1}` - go ahead.
Errors: `400` invalid offer/path, `403` not connected, `409` duplicate
`transferId`, `413` manifest too large, `507` receiver disk too small.
`{"error": "..."}` is always present on failures; show it to the user.

### 2. Upload each file

```
PUT /transfer/<transferId>/files/<index>
X-Sender-Id: <your deviceId>
Content-Type: application/octet-stream
Content-Length: <size>            // REQUIRED, must equal the offered size

<raw bytes>
```

* Send files one after another (the desktop sender does).
* No chunked encoding: `Content-Length` is mandatory (`411` otherwise,
  `400` if it differs from the offer).
* `200 {"success": true}` once the file is fully written and renamed into place.
* If the connection drops mid-file the receiver discards that file; re-send it
  (the index is free again) or cancel the transfer. There is no byte-range
  resume in v1.

### 3. Complete

```
POST /transfer/<transferId>/complete
X-Sender-Id: <your deviceId>
{}
```
`200` when every file arrived, `409` if some are missing.

### Cancel (either direction of failure)

```
POST /transfer/<transferId>/cancel
X-Sender-Id: <your deviceId>
{}
```
Always send this on error or user cancel so the receiver can delete partial
files immediately. Otherwise the receiver gives up after 60 s of silence.

## Receiving (what a mobile receiver must do)

Expose the same four routes on port 47621 and, for each:

* Authorise: `senderId` is a connected device **and** the request comes from
  that device's IP. Re-check on every request.
* Treat `relativePath` as hostile. The reference receiver
  1. splits on `/` and `\`, drops empty and `.` segments,
  2. rejects the whole offer if any segment is `..`,
  3. replaces `<>:"|?*` and control characters with `_`, strips trailing
     dots/spaces, avoids Windows reserved names (`CON`, `NUL`, ...),
  4. verifies the resolved path is still inside the receive folder,
  5. never overwrites: existing names become `name (1).ext` / `Folder (1)`.
* Write to a temporary name (`<file>.shareby-part`), check the byte count equals
  the offered size, then rename. Delete partial files on error/cancel.
* Check free space against the offered total and answer `507` if it will not fit.

### Android notes

* Files picked with the system picker are `content://` URIs, not paths: build
  the manifest from `OpenableColumns.SIZE` / `DISPLAY_NAME` (and the document
  tree for folders), and stream from `ContentResolver.openInputStream()`.
* Use a foreground service for transfers so Android does not kill the upload
  when the screen turns off.
* The desktop app already shows a phone icon for `platform: "android"` and
  `deviceType: "Phone"`.

## Quick test with curl

```bash
ID=$(uuidgen)
curl -X POST http://<desktop-ip>:47621/transfer/offer \
  -H 'Content-Type: application/json' \
  -d '{"version":1,"transferId":"'$ID'","senderId":"<connected-id>",
       "files":[{"index":0,"relativePath":"hello.txt","size":5}]}'
curl -X PUT http://<desktop-ip>:47621/transfer/$ID/files/0 \
  -H 'X-Sender-Id: <connected-id>' -H 'Content-Type: application/octet-stream' \
  --data-binary 'hello'
curl -X POST http://<desktop-ip>:47621/transfer/$ID/complete \
  -H 'X-Sender-Id: <connected-id>' -d '{}'
```
(The request must come from the IP the desktop app has on file for that device.)
