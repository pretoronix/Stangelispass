# Join by QR Code: Design

**Why:** friends at the table should get into a round quickly. Today the invite QR code can only be read by the scanner
inside the app. With the phone's own camera it shows a piece of text, and somebody without the app gets no help at all.
The code also stops working after 2 hours, which is too short for a weekend.

This is the third of four parts: offline (done), weekend rounds (done), joining by QR code, drink sizes.

## Design (approved)

- The phone's camera reads the code, opens the app and joins the round.
- Without the app it opens a small web page with the store link. After installing, the code is scanned again.
- The code works until the round ends.

**Non-goals:** joining right after installing without a second scan, Android, a join link that can be switched off,
joining without a connection.

## Approaches

- *A web link that iOS hands to the app (Universal Link, chosen):* one code for everybody, and the page is the fallback.
  Needs a file on the website and an entitlement in the app.
- *The app's own scheme (`stangelispass://`):* no website, but without the app the camera shows an error.
- *A service for deferred links:* joins right after installing, but brings a third party and tracking into the app.

## Decisions

- The link is `https://<legal site>/join#<round id>`. Browsers do not send the part after `#`, so the website never learns
  which round it is. The round's name is not in the link.
- The link arrives in `+native-intent`, waits until the age question is answered and the profile is loaded, and then takes
  the same way as a code scanned in the app.
- **A profile is asked before it joins** ("Join Round?"). A link can be opened by accident or come from a stranger, and the
  members of a round see names and drinks. Somebody without a profile enters a name first, as today.
- **The server decides until when one can join:** while the round is not ended and its time is not over. An extended round
  takes new people again. Organizers can still add people. Until now only the 2 hours in the code were checked, by the app.
- The app says why joining failed: the round is over, or the person was removed from it.
- The page is static, without JavaScript, in German and English, and says that the app is for iPhone only.
- **Compatibility:** codes of older app versions still work in the new app. Older versions do not recognize the new code in
  their scanner; with the camera their owners get the page with the store link. The migration can go live before the app
  build; older versions then say "Failed to join" for a round that is over.
- **Order:** website and migration first, then the app build. iOS reads the file on the website when the app is installed.
