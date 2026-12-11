# Changes made while connecting the new website UI

Every change to the backend made while wiring the new UI (`ui-preview/`) to this API is listed here.
The shape of every request and response is unchanged unless a line below says otherwise.

## Step 1: catalog

### Score is now out of 5 (was out of 10)
- `shared/grading.ts` `scoreFromPoints(points, batteryHealthPct?)`:
  `5 - points * 0.1 - (100 - battery %) * 0.03`, kept between 1 and 5, rounded to 0.1.
  This is the same rule the website uses, so the number on the site and in the API match.
- `computeVisual` passes the battery health in. Grade (A/B/C) and its rules are unchanged.
- Field names are unchanged: `Visual.score` and `CardSummary.score` are still `number | null`, only the range is now 1 to 5.
- `server/views.ts` fact sheet for the AI: `conditionScoreOutOf10` renamed to `conditionScoreOutOf5`
  (internal to the bot prompt, not part of any API response).
- Tests updated in `shared/grading.test.ts`.
- Not updated: the old admin pages in `web/` still print `/10`. The new UI replaces them.

### Sample photos for demo laptops
- `server/storage.ts`: an `s3Key` that starts with `static/` points to a photo that ships with the website.
  `presignGet("static/photos/x.jpg")` returns `/photos/x.jpg` (no S3 call).
  `deleteObjects` skips these keys, and `retriggerAnalysis` refuses them.
- `server/router.ts` `POST /api/cards/:id/frames/:frameId/retry`: returns 400 `sample_photo` for a static photo
  (otherwise mock mode would overwrite its boxes).
- No new fields: `Frame.s3Key` is still a string and `FrameView.imageUrl` is still a URL (now relative for sample photos).

### Demo seed = the website's 4 sample laptops
- `server/seed.ts`: the 10 made-up laptops with no photos are replaced by 4 laptops that have a photo:
  Dell Latitude 7420, Apple MacBook Pro 14, Lenovo ThinkPad T14, HP EliteBook 840 G8. All marked SYNTHETIC and `demo: true`.
- Each card still gets 6 frames (all sides covered). The `keyboard` frame carries the one square photo
  (`static/photos/<file>.jpg`, 1000 x 1000) and its defect boxes, placed on the real marks in that photo.
  The other 5 frames have no image (`s3Key: null`), as before.
- `Device.os`, `screen.refreshHz` and `windowsLicensed` now come from each spec (MacBook: macOS, `windowsLicensed: null`).
- Warranty text is in plain English.
- `server/api.test.ts`: seed test expects 4 cards instead of 10.
- The photo files live in the website (`ui-preview/public/photos/`). When the new UI is deployed as the Netlify site,
  `/photos/...` is served from there.

### Merge with main (bot rules, shop renamed to Parakh)
- `server/seed.ts`: merge conflict on the first comment line only. Kept both: shop name "Parakh (SYNTHETIC)", 4 sample laptops.
- `server/chat.test.ts` ("a real conversation"): the seed no longer has Dell Latitude 7490 / ThinkPad T480 / L490.
  The same conversation now uses Dell Latitude 7420 (for 7490) and Lenovo ThinkPad T14 (for T480 and L490).
  The bot code itself is unchanged.
