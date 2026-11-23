# Codex Implementation Task — Brand-specific RTSP Camera Setup

## Goal
Implement a camera setup UI for JubTa Vision (or the current repository's camera-management feature). Users first choose an NVR/camera brand, then choose **Form** or **RTSP URL**. **Other / Custom must always use RTSP URL only.** Make the feature fit the existing framework, architecture, conventions, and styling; do not rewrite unrelated functionality.

## Before coding
1. Inspect the repository and identify the frontend framework, backend, camera models, persistence, streaming pipeline, and existing API routes.
2. Reuse existing components, validation, auth, and secrets handling. If no backend or persistence exists, implement the UI and URL-generation module cleanly and document the integration points; do not fake working Test/Save functionality.
3. Make a brief implementation plan, then implement, test, and report changed files and commands.

## UX flow
1. Show a **Select Brand** grid: Hikvision, HiLook, Dahua, IMOU, Uniview (UNV), Reolink, TVT, XM/XMEye, Other / Custom.
2. For all brands except Other / Custom, show a two-option switch: **Fill Form** (default) / **Use RTSP URL**.
3. When Other / Custom is selected, hide the mode switch and show only the manual URL entry.
4. Include a Camera Name field in either mode.
5. Form mode: display fields relevant to the selected brand, generate the RTSP URL, show a **masked** preview, and allow Copy URL on explicit user action.
6. URL mode: display only Camera Name and RTSP URL, hiding generated-form connection fields.
7. Switching brands must clear incompatible overrides and revalidate; avoid silently losing an entered manual URL (confirm or preserve draft).
8. Use Thai UI labels consistent with the application; support keyboard navigation, mobile layouts, and clear inline validation.

## Form fields
| Field | Type | Default | Notes |
|---|---|---|---|
| Camera Name | text | empty | Required; user-friendly camera identifier |
| Brand | enum | Hikvision | Required in auto mode |
| Host / IP | text | empty | Required; IPv4, IPv6 or DNS; validate |
| RTSP Port | number | 554 | 1–65535 |
| Username | text | empty | Optional when anonymous access is supported |
| Password | password | empty | Never expose by default |
| Channel | integer | 1 | Positive integer; do not assume all devices have 32 channels |
| Stream Type | select | Sub Stream | Main / Sub; optional extra streams only if model supports them |
| RTSP Path Override | text | empty | Advanced, optional; prefer manual URL for unsupported templates |
| RTSP URL | textarea | empty | Required only in URL mode; full `rtsp://` URL |

## Brand templates
Templates below are **common examples**, not guaranteed for every firmware/model. Keep templates in a separate typed/config-driven registry, with per-brand notes and support for model-specific overrides. Do not assert that all devices expose a substream.

| Brand | Main path | Sub path |
|---|---|---|
| Hikvision | `/Streaming/Channels/{channel*100+1}` | `/Streaming/Channels/{channel*100+2}` |
| HiLook | `/Streaming/Channels/{channel*100+1}` | `/Streaming/Channels/{channel*100+2}` |
| Dahua | `/cam/realmonitor?channel={channel}&subtype=0` | `/cam/realmonitor?channel={channel}&subtype=1` |
| IMOU | Model-dependent; Dahua-style may work on some models | Model-dependent |
| Uniview | `/unicast/c{channel}/s0/live` | `/unicast/c{channel}/s1/live` |
| Reolink | `/Preview_{channel:02d}_main` | `/Preview_{channel:02d}_sub` |
| TVT | `/ch{channel:02d}/0` (verify model) | `/ch{channel:02d}/1` (verify model) |
| XM/XMEye | Vendor/firmware-dependent; legacy formats vary | Vendor/firmware-dependent |
| Other / Custom | Manual RTSP URL only | Manual RTSP URL only |

For IMOU, TVT and XM/XMEye, avoid promising universal auto-generation: show an explicit compatibility notice and provide immediate manual-URL fallback. If the existing codebase has verified model templates, prefer those. Do not embed password in URL path unless required by a verified model template.

## URL construction
- For standard templates: `rtsp://{encodedUsername}:{encodedPassword}@{host}:{port}{path}`; omit auth entirely if credentials are not provided. Support bracketed IPv6 hosts.
- Encode username/password safely; do not double-encode already normalized components. Preserve query strings in template paths.
- Validate scheme `rtsp://` (and `rtsps://` only if the existing media stack supports it), host, port, and path. Reject malformed values with actionable messages.
- Mask credentials in all UI previews, error messages, analytics and logs. Copying the full URL should be an explicit user action with a warning that it includes secrets.
- Treat custom URL as a complete user-supplied URL; do not append form fields or rewrite its path.
- Do not put credential-bearing URLs in browser history, query parameters, localStorage, or frontend telemetry.

## Test Connection
- Wire **Test Connection** to an existing backend endpoint if available; otherwise add an authenticated endpoint following repository conventions.
- Backend must validate and authorize target host/port, enforce network access policy and SSRF protections (including DNS resolution and redirects/rebinding), use timeouts, and rate-limit attempts.
- Probe with FFprobe/FFmpeg or the existing RTSP service; use TCP as an initial transport default, with UDP as an advanced option if supported.
- Return safe metadata when available: connection status, video codec, width/height, FPS, and optionally bitrate. Never return secrets or raw URLs.
- Distinguish auth failure, timeout, unreachable host, unsupported path/stream, and codec errors.
- Do not pretend that constructing a syntactically valid URL proves the camera is reachable.

## Save Camera
- Persist camera name, brand, mode, channel, stream type, host/port, optional model/template identifier, and secret reference according to the existing data model.
- Encrypt credentials at rest with an existing secrets mechanism; avoid plaintext database fields or logs. If no secure mechanism exists, document and implement an appropriate server-side approach before enabling Save.
- Ensure user/tenant ownership and permission checks. Never return passwords in API responses.
- On success, update the existing camera list and provide clear feedback.

## Suggested component boundaries (adapt to repository)
- `BrandSelector`
- `ConnectionModeSelector`
- `CameraDetailsForm`
- `BrandConnectionForm`
- `ManualRtspUrlForm`
- `RtspUrlPreview`
- `rtspTemplates` (data registry)
- `buildRtspUrl` / `validateRtspConfig` (pure utilities)
- `cameraConnectionService` (test/save integration)

## Acceptance criteria
- [ ] All nine brand options appear and are selectable.
- [ ] Other / Custom always displays URL-only mode; form toggle is absent.
- [ ] Every other brand supports form/manual URL selection (with compatibility warnings where appropriate).
- [ ] Manual URL mode hides IP, port, username, password, channel and stream controls.
- [ ] Hikvision channel 3 Main generates `/Streaming/Channels/301`; Sub generates `/Streaming/Channels/302`.
- [ ] Dahua channel 3 Sub generates `/cam/realmonitor?channel=3&subtype=1`.
- [ ] Uniview channel 3 Sub generates `/unicast/c3/s1/live`.
- [ ] Empty/invalid host, port, channel, and URL are rejected.
- [ ] Preview masks secrets; copy works only when requested.
- [ ] Test and Save use real backend integrations or are visibly disabled with an explanation; no mock success.
- [ ] Works on desktop and mobile; follows existing visual style.
- [ ] Unit tests cover brand templates, special characters in credentials, mode changes, validation and Other / Custom behavior.
- [ ] Existing tests/lint/build pass, or failures are clearly reported.

## Deliverables
1. Working implementation in the existing repository.
2. Tests for URL generation, validation and UI branching.
3. Short README/documentation for adding a brand or model template.
4. Summary of files changed, how to run/test, and any unimplemented backend dependencies.

**Important:** Do not hardcode the example IP, user credentials, or a real password. Do not change the RTSP stream-processing pipeline unless necessary for the integration. Prefer the repository's existing stack and patterns.
