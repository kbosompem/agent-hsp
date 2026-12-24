# Changelog

All notable changes to Agent HSP are listed here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Version numbers follow [Semantic Versioning](https://semver.org/). While the version starts with 0, any release may change behaviour.

## [Unreleased]

### Fixed

- Phone view: the picture no longer freezes when another window covers the console on a Mac. It stayed on the old slide and still said "live". NDI output waited the same way and is fixed too.
- Phone view: the page reconnects by itself after the phone was locked, the Wi-Fi dropped or the app restarted, asks again for a picture that did not arrive, and dims the picture while it is not connected. The app restarts the phone view's server if it stops.

## [0.5.2] - 2026-12-21

### Changed

- A verse that is being recited shows while the preacher is still saying it, and a full recitation goes up at once, like a spoken reference.
- A short quote of a verse's opening words now finds the verse. "If any man lacks wisdom" finds James 1:5. The AI quote check also answers sooner.
- When the preacher teaches past a named range, the slides move on to the next verse in it, after 45 seconds and 25 unrelated words. Hold still stops this.

### Fixed

- A reference the speech-to-text misheard ("Germain thirty two seventeen" for Jeremiah 32:17) is now found by asking the AI once. The answer is kept only when its chapter and verse numbers were actually heard.
- Pressing Listen when it cannot start now shows why, with a button that opens Settings. When the speech model is missing, it says how to load it. The reason also goes to the log.

## [0.5.1] - 2026-12-19

### Fixed

- Windows: empty black windows titled with a path in the Roaming folder no longer open during YouTube searches, previews and downloads. They belonged to the YouTube downloader, and closing one stopped the download.
- Windows: YouTube videos failed to download with "Requested format is not available" on computers without ffmpeg. The app now gets ffmpeg by itself, once (100 MB, checked to be the exact file expected). On a Mac without it, the message says what to install.

## [0.5.0] - 2026-12-19

### Added

- Light mode for slower computers (Settings): Auto, On or Off. The console shows videos and motion backgrounds as still pictures, and YouTube videos download at 720p. The projector still plays them. Auto turns it on with 4 processor threads or fewer, or 8 GB of memory or less.

### Fixed

- A video's picture and sound on the projector could be out of step. They were two copies, one in each window, and a picture that fell behind jumped up to four times a second to catch up, which slowed a slow computer further. The projector now plays both from one player. If the projector window is closed or may not play sound, the console plays it as before.

## [0.4.0] - 2026-12-16

### Added

- Phone view: watch the projector from a phone. Projector menu, "Phone view", then scan the QR code (or open the address shown) on the same Wi-Fi. The page shows the projector picture within a second of each change, the verse reference, and whether the app is listening or on Hold; it keeps the phone awake after a tap and goes full screen sideways. Watch-only. The app serves it on port 4747 (or the next free one up to 4757).
- NDI® output (NDI® is a registered trademark of Vizrt NDI AB; https://ndi.video). Projector menu, "NDI output": "Output" sends the slide as the room sees it and "Lower third" sends verse and lyric text in a band at the bottom over a transparent background, so vMix, OBS or ProPresenter can key it over a camera. Both are 1920×1080 at 30 fps, can run together, and show how many receivers are watching. The console draws each slide once when it changes; a picture or motion background on this computer is laid under it by the app with ffmpeg, so motion backgrounds move on the stream (without ffmpeg the still picture is sent). An empty screen or a media video goes out black. The NDI Runtime is not bundled: install it free from ndi.video (the menu links to it when it is missing). Signed Mac builds may now load libraries signed by another team, which libndi needs.
- Words defined on request. When the preacher asks what a word means ("what is the meaning of master?", "define covetousness", "what does the word mammon mean?") or spells one out ("M-A-M-M-O-N, find it in the dictionary"), a definition slide goes up with the everyday meaning (Open English WordNet), the Bible-dictionary entry (Easton's, 1897) and the Greek or Hebrew words behind it with their Strong's numbers. All three are built into the app (3.6 MB) and work offline; see `assets/DICTIONARIES.md`. Any new verse takes over, "HSP wrong" or U brings back what was up, the same word is not defined again within 90 seconds, and under Hold the operator is only told. Questions that are preaching ("what does Paul mean here?", "so what is a Christian?", "the meaning of Christmas") are not dictionary queries. On 2026-12-13 the congregation looked up "master" and "mammon" on their phones.
- A list of readings named in a row ("John 3:16, Romans 10:9 and Ephesians 2:8", each within 8 seconds of the last and before he reads the first) no longer flashes through to the last one. The first goes up; the rest wait under "Readings named" on the Live page for the rest of the service. Any one goes up when he names it again, starts reading it (in any translation he may read from), or says "next scripture" or "next passage", or when the operator clicks it. A list is named in one breath, or in the next sentence when that sentence is little more than the reference; a correction ("Romans 6:5, I mean 8:5", or the same chapter and verse in another book) or the next verse of the same chapter is not a list.
- The sermon summary goes up on its own in a teaching stretch: when the verse on screen has been up two minutes, he has not read from it for a minute, and he is still talking. Once per verse, never under Hold or in a range still being read; any new verse takes over, and with the AI summary on the slide updates with the AI's outline. If he reads from the verse again, in any translation he may hold, the verse comes back. A verse named while the summary is on its way wins. On 2026-12-13 the summary never showed, through seven minutes of stories after Proverbs 28:20 and the recap at the end. (A 60-second version was removed in 0.2 because it cut in while he was still on the verse; this one waits until he has stopped reading from it.)

### Fixed

- A verse number above 89 after a named chapter is no longer taken for Psalm 119: "First Timothy chapter six verse ninety ten" put up Psalm 119:90 on 2026-12-13. Without a chapter ("Samuel one nine verse one zero five") it still is. "Timothee", a speech-model spelling, is Timothy.
- On a Mac, a microphone chosen by name (not the system default) kept recording after Stop, and after a lost-and-found USB device came back. The next Listen then had two copies feeding it. On 2026-12-13, Listen at 12:28 and again at 12:31 wrote every sound twice: the 56-minute service was saved as 112 minutes, and the speech model heard stuttering audio all service, so most verses were missed, late or wrong. A stopped microphone now really stops.
- If sound arrives faster or slower than real time (more than 10% fast or 15% slow over 30 seconds), the operator is told to press Stop, then Listen, and the log records it. It counts all audio reaching the app, so a second stream left running shows as twice real time.

### Changed

- A translation asked for from the pulpit ("give me the NLT") stays for the rest of the service, as if chosen under Translation on the Live page, which now shows it. The passage on screen changes to it, all of a range included, and so does every verse after it, until another translation is asked for or chosen. Only an outright request counts ("give me the NLT", "NLT please", "the NLT version." on its own); "the King James Version says..." is a quotation and changes nothing. It used to be for one verse only: on 2026-12-13 he asked for the NLT at 1 Kings 18:21, then read 1 Timothy 6, Proverbs 28:20 and all of 2 Kings 5 from it while the screen went back to the KJV. The app still starts in the KJV.
- "Keep going", "next verse", "next one", "next please" and "go to the next one" move on when they open or close a sentence, even when the reading follows in the same breath with numbers in it ("keep going, yes, and he said he would like 75 pounds of silver" was ignored on 2026-12-13, so 2 Kings 5:22-25 never went up). Said in the middle of a sentence they are talk ("if you read the next verse, take my yoke"). With Deepgram or Nemotron, "keep going" moves as soon as it is heard, before the reader starts, unless the words after it may lead into a reference ("next one is Romans 8:28" waits for the whole sentence); one sentence never moves the screen twice.
- A verse number called out while a passage is up goes up when it is ahead of the screen, anywhere in the range on screen, or up to 12 verses ahead when the call is explicit ("go to", "verse", "sorry", "no"); a bare number moves at most 3, and counting ("one, two, three, four...") is not a call. Examples: "go to 11", "I said 12, sorry", "18, 15, no, 16", "18, 19, 20" (the last one said). It used to be a bare number up to 3 ahead, and a line of digits alone ("14.") was thrown away as noise.

## [0.3.2] - 2026-11-26

### Added

- The macOS installer is signed with an Apple Developer ID and notarized by Apple, so it opens without the "Open Anyway" step in Privacy & Security. The Windows installer is not signed yet.
- The same verse in two translations at once, side by side or one above the other. On the Live page, under Translation, choose a second translation ("With BSB") and the layout; every verse then shows in both. A service reading follows that choice, or has its own (another second translation, none, or the other layout). With two translations on a slide, "as many as fit" puts half as many verses on each slide.

- The screen follows a reading into the next verse whichever Bible the preacher reads from: the translations on screen, the KJV, and the NLT or NASB when imported. With a single verse up it moves when he starts the next verse (finishing a verse and then talking about it does not move it); in a range it moves as before, when he finishes the slide. On 2026-11-01 Romans 4:20 was read from the NLT and never followed, so "next verse" showed 20 instead of 21.
- Verses quoted or paraphrased without a reference go up. When the AI model is on (Settings, the same one as the summary), every 15 or so words that word matching did not place are sent to it with the words before them, and it names the verse being quoted, in any translation it knows (NIV, NLT, NASB and the rest) or as a close paraphrase. The app shows that verse only when the words just spoken hold enough of it (two or more of its words, and a quarter of them) in a translation on this computer, so the AI cannot put up a verse nobody said. On five recorded sermons with 86 marked quotes, 60 were caught against 38 by word matching alone, with under one wrong verse an hour; the answer comes about 1.5 seconds after the line. It costs about 200 short AI calls an hour.
- Word matching of recited verses also uses every translation you imported (the NLT, a NASB), not only the KJV, BSB and WEB, and it is rebuilt when one is imported or removed. During a prayer ("oh God", "in the name of Jesus", "we pray") it needs most of a verse: "Lord, increase our faith" put up Luke 17:5 in the closing prayer on 2026-11-01.
- "Twenty one." said on its own while a passage is up shows that verse, when it is one of the next three.
- The preacher's books. On the Bibles page, under "Preacher's books", import Dag Heward-Mills's books (the free EPUBs from dagbooks.org: the "Download All Books" zip, single EPUBs, a folder, or PDFs where Poppler's pdftotext is installed). They are indexed on this computer and never shipped with the app. A sentence the preacher quotes from one ("Daddy says...", "Bishop always says...") comes up as a "book quote" card with the book's own words; it goes on screen, with "Dag Heward-Mills" and the book's name, only when the operator presses "Show on screen". Chapter titles and headings count as passages too ("If You Are Too Busy to Pray Then You Are Too Busy" is a chapter of How to Pray). A cue such as "Daddy", "Bishop" or "in his book" lets about six words in a row match; without one it takes ten, with a changed word here and there allowed and a repeated phrase counted once. Verses the book quotes are left out, so a recited verse is never taken for a book quote. With all 131 English books, 29 hours of recorded sermons gave 12 matches, all real quotes, and no wrong ones. Book quotes are listed in verses.md.
- The AI summary sees more. Verses the preacher named that never went on screen (Psalm 119:105 and 1 Kings 13 on 2026-11-01) can be listed under a point, and a point that rests on a Bible story says so. With books imported, up to two book chapters close to the sermon (by the verses and words they share) are sent along as a guide; on 22 recorded sermons the ones preached from Backsliding, Those Who Leave You and Those Who Honour You found their chapter, and most others found none: their headings, numbered points and verses. The AI is told to use a chapter's wording only for points the preacher actually preached, and to name the book he quoted.

### Changed

- "HSP" on its own does nothing. Preachers use it as the operator's name ("where's my HSP?", "did you find the song? HSP"), and on 2026-11-01 that took the right verse down twice. "HSP wrong" or "HSP no" takes the last verse down; "HSP clear the screen", "HSP next" and "HSP John 3:16" work as before, and so does U on the keyboard. A sentence with HSP that is no instruction is checked for verses like any other.
- A translation asked for from the pulpit ("the NLT") is for the verse on screen only. The next verse is back in the translation chosen on the Live page. Choosing a translation on the Live page still changes it for good.
- N and P move to the next and previous slide (as → and ← do), going on into the next or previous item at the end of one. Shift+N and Shift+P jump straight to the next or previous item. The projector's "bring to front" key moves from P to F.
- Hold turns itself on only while listening. Going live on a song or reading, or putting up Blackout or Logo, used to turn Hold on even when nothing was being listened to, where it does nothing, so it looked like it came on by itself.
- The header is simpler. The Listen button sits beside the sound-level meter, and the separate IDLE badge is gone: a warning ("BEHIND 5 s", "NO SOUND") shows in the meter itself while listening. The Projector menu is an icon, last in the row.
- Service items sit closer together, so more of the order of service fits without scrolling.

### Fixed

- "Psalm 119 verse 105" misheard as "Samuel one nine verse one zero five" shows Psalm 119:105 (it showed Joshua 1:1). Verse numbers read digit by digit with a zero ("one zero five", "one oh five") are understood, "Psalm one nineteen" is Psalm 119, and a verse number above 89 always means Psalm 119, the only chapter that long.
- References written in digits keep chapter, verse and range apart: "Psalm 1:1-3" (as Deepgram writes it) was read as Psalm 113, and "verse 1-4" as verse 1.
- A stumbled reference shows the verse meant: "Luke one thirty, one thirty seven" is Luke 1:37, not 1:31 to 37.
- Recordings keep true time. The audio converter dropped the leftover fraction of a sample on every audio callback (0.4% at 48 kHz), so a 78-minute recording came out 18 seconds short and transcript times fell behind the verses shown.
- Typing a reference under the verse picker now selects it in the picker: short and partial names ("Zec 2:3", "1cor 13", "Ps 23") and half-typed references ("John 3:") are understood, not only full book names.
- Service items can be dragged into a new order again. The console window let macOS handle every drag as a file drop, so a dragged item never reached the list.
- Deepgram no longer goes silent in the middle of a service. The quiet detector added in 0.3.0 counted speech only when it was three times louder than the quietest moment of the last half minute, and paused after 10 seconds without it. A church sound-board feed never goes that quiet between sentences (reverb, keyboard pads, "amen"), so on 2026-10-25 it paused again and again during the preaching and would have ended the session after 16 minutes, losing 81% of the words. Speech now needs to be 1.5 times louder than the floor and the pause comes after 30 quiet seconds: replayed on that service, 1% of words fall in a pause, none of the eight recorded sermons pauses at all, and the overnight recording from 2026-10-23 still stops by itself (after 65 minutes instead of 36).

## [0.3.1] - 2026-10-24

### Fixed

- "Which display is which?" no longer leaves a number stuck on screen. Pressing it twice within four seconds left the first press's number up for good, covering the console until the app restarted. A new press now replaces the numbers still showing, and a click on any display's number closes them all at once.
- Displays are listed by the name macOS gives them ("Built-in Retina Display", "DELL U2720Q") instead of "Monitor #41038".

## [0.3.0] - 2026-10-24

### Added

- Preview on the Media page (#26): click a YouTube result's picture to watch it in a wide player before downloading it, or the eye button on a library item. It plays on the console only, starts with the sound off (the console's sound may be going to the room), and offers Get, or Show on projector and Add to service. YouTube previews use yt-dlp's stream addresses: HLS on macOS (WebKit stalls on YouTube's separate picture files), separate picture and sound kept in step on Windows.

- Projector menu in the console header (#29): bring the projector window to the front (P key), reload it, close it, fill a chosen display, "Which display is which?" (a big number on each display for four seconds) and "Bring back as a window on the main screen". The button turns red when the projector window is closed, and choosing it reopens the window with the current slide. Double-click fills the display without a separate macOS Space.
- Settings is a page in the top bar (#27), with the console's own look (dark mode, built-in and tweakcn themes) first.
- AI sermon summary. Settings has an "AI summary" section for any OpenAI- or Anthropic-compatible service: z.ai (GLM), Claude, OpenAI, or a model on this computer through Ollama or LM Studio, with presets, a saved key that never leaves the app's data folder, and "Save and test". While listening, the sermon's title, big idea and points with their verses appear under Sermon notes and update every minute and a half; "Summary now" and "Copy notes" use them. At Stop the session folder gets `summary.md` (a final pass over the whole sermon) and `verses.md` (only the verses shown) next to the recording and `transcript.txt`. On three recorded sermons with glm-5.3-flash, the final outlines matched the hand-written ones (for example all seven steps of "Seven Steps to the Can-Do Man"), each in about 10 seconds.
- Deepgram no longer bills for an empty room. After 10 quiet seconds it stops sending audio (a KeepAlive holds the connection, which Deepgram does not charge for) and resumes, with the second before, when someone speaks. A steady hum such as a fan or air conditioning counts as quiet. After 5 quiet minutes the session stops and is saved. Every hour of Deepgram listening asks "Still listening?"; no answer within 5 minutes stops it. Replayed on the 9.6-hour session left running overnight on 2026-10-23, it would have stopped after 36 minutes, 29 of them billed; on three recorded sermons it never paused mid-sermon. `examples/spend_gate.rs` replays any recording this way.

### Changed

- With Deepgram and Nemotron, spoken references show from the first partial transcript instead of waiting for two in a row: about 1 second sooner with Deepgram (typical 1.6 s to 0.5 s on the recorded sermon clips). Whisper keeps the two-in-a-row check (without it, the latency fixtures showed 57 wrong verses instead of 12). If the next words change the reference within 1.5 seconds ("verse eleven" becoming "eleven, twelve"), the new verse replaces the first, which then stays out of undo, history and the summary.

### Fixed

- Motion backgrounds start by themselves (#28). Under macOS Low Power Mode WebKit refused to start any video without a click on the projector; the projector now asks the app to start it.
- A spoken two-word number at the end of a partial ("verse thirty two") no longer shows verse 30 for a moment before the rest arrives.

## [0.2.0] - 2026-10-14

### Added

- Error log: errors from the app and its screens go to `agent-hsp.log` in the app's data folder. Settings has "Open log folder".
- First-run setup offers each download as an optional checkbox: Nemotron, Whisper, yt-dlp, ShemenMusic songs, ShemenMusic backing tracks. It can be run again from Settings.
- Verse picker in VideoPsalm style: all 66 books, chapters and verses visible at once. Click a book, click a chapter, then click or drag across verses.
- The Windows build includes Nemotron. CI builds sherpa-onnx with the DLL C runtime and caches it.

- ShemenMusic and Songbook tabs beside YouTube on the Media page. ShemenMusic lists the songs on shemenmusic.com (the church's music repository) with their backing tracks and lyrics; search titles and lyrics, preview, and "Get" puts the lyrics in the song library (verses, choruses and repeats in singing order) and downloads the track. Songbook opens a songbook file (JSON of songs, lyrics and track links, e.g. made from a PDF songbook; MediaFire links are followed to the file) and "Get all" loads it. Tracks download one at a time and are never fetched twice. Adding a song whose backing track is downloaded sets it to play once when the song goes live ("Play its backing track" on the Service page does the same for songs already in a service). Changing the background audio of the item on screen takes effect at once.
- Scripture readings have Book, Chapter, From verse and To verse pickers (typing a reference still works). Any service item can have its own background (photo or motion, from the same choices as the Look page) while it is live. Double-click a song to add it and go live; double-click media to play or show it.
- Media library (Media page) with five folders: General video, Song video (no lyrics), Song audio, Instrumental audio, Instrumental with lyrics. Add files from the computer, or search YouTube in the app and download into a folder (yt-dlp, fetched on first use and kept up to date; HD video when ffmpeg is installed, H.264 preferred). Live streams are left out of results. A notice reminds churches to download only what they have the right to use.
- Audio while projecting: a player bar at the bottom of the console (play/pause, seek, loop, volume, mute, 4-second fade out, stop) that keeps playing while slides change. Service items: Video (plays full screen on the projector with sound; play/pause/restart on the live screen) and Audio; any item can start background audio (looping by default) or fade it out, e.g. piano under a prayer session's topics and verses.
- Translation details: every Bible has a short name (NLT), full name, edition and copyright notice. The bundled ones are filled in; imported ones are edited on the Bibles page (Edit), saved with the translation, and can be removed. Slides show the short name after the reference by default ("JOHN 3:16 · NLT"); the Look page switches to full names. Dropdowns show "NLT · New Living Translation".
- Verse ranges on one slide: "Verses per slide" on the Look page (As many as fit, 1, 2 or 3) and per reading on the Service page. "As many as fit" puts short ranges like John 3:16-17 together (up to 4 verses, about 350 characters) with small verse numbers, and splits long passages; following the reading moves on after the last verse on the slide.
- Each scripture reading in a service has its own translation picker (default: the Live page's translation), saved with the reading.
- Console themes from tweakcn are saved under "Your themes" in Settings, named from the theme or by you, shown with colour dots, selectable and removable.
- My photos and My motion tabs on the Look page: add your own pictures (JPG, PNG, WebP, GIF) and videos (MP4, MOV, M4V, WebM). They are copied into the app data folder, listed in backgrounds/user.json, kept between runs, can be removed, and travel in service bundles. Replaces the one-off "Use my own picture".
- Export a service two ways from the Service page menu: "for this computer" (.hspservice: the order of service, songs by reference, background by its path) or "bundle for another computer" (.hspbundle: a zip with the songs in full, the projector look and the background file). Import reads either: songs are matched by title, missing ones are added from a bundle, and its look can be applied with one click.
- Recordings are compressed at Stop to audio.m4a (AAC 48 kbps, about 21 MB an hour instead of 115 MB) with macOS's built-in afconvert. Recording itself stays WAV so a crash loses almost nothing; continuing a session converts it back first. Windows keeps WAV for now.
- Listen starts a session folder named by local date and time; Stop saves audio.wav, transcript.txt (raw transcript with times) and summary.md (title, outline, every verse shown with its time, key lines). Listen after a recent session asks whether it is the same service (append to the same recording) or a new one. Going live on the Sermon item continues the day's session without asking. "Open recordings folder" in Settings.
- "HSP" from the pulpit means the wrong thing went up: the last verse comes down, what was on screen before it comes back, and that verse stays off for a minute. It acts on the first partial transcript. Words after it are an instruction ("HSP clear the screen", "HSP next", "HSP John 3:16"). Works under Hold. U on the keyboard does the same undo.
- "Clear the screen", "clear the board", "take it down": the Logo screen with no text; L brings the slide back.
- Agent HSP logo (brand/agent-hsp-icon.svg): app icon, console header, page icons and website.
- Voice commands: "next" on its own, "next chapter", "previous chapter", "jump to chapter 2", "go to chapter 4 verse 5" (also "vs"), and spoken numbers ("go to verse twenty"). "Chapter 4 verse 5" without a book uses the book on screen.
- Deepgram (online, paid) as a third speech engine in Settings, with the API key stored only on this computer. Streams 16-bit audio to Deepgram's live service and reconnects on its own if the connection drops.
- The Look page is an accordion (background, free photos and motion, text and dimming, church name and corner logos), with Photos and Motion tabs and video preview pictures.
- Corner logos: each of the four corners of verse, lyric, announcement and summary slides can show nothing, text, or a logo picture with its own size (Look page). The Logo screen can show a picture instead of the church name.
- Optional Nemotron streaming speech engine (NVIDIA Nemotron 3.5, 0.6B, run locally with sherpa-onnx and Bible book-name hotwords). Choose it in Settings. Verses typically reach the console about a second after the reference is spoken. Build with `npm run build:nemotron` after `scripts/sherpa/build.sh`.
- Three more bundled translations: Berean Standard Bible (BSB, public domain), Literal Standard Version (LSV, CC BY-SA 4.0) and Free Bible Version (FBV, CC BY-SA 4.0). KJV stays the default. Licences and credits are in `desktop/crates/preso-core/assets/BIBLES.md`. `scripts/bibles/usfm2json.py` rebuilds them from eBible.org USFM. The app binary grows by about 12 MB.
- Free stock backgrounds: 40 photos and 40 motion backgrounds from Pexels, chosen in the Look page, downloaded on first use (not bundled) and credited to their creators. Motion (video) backgrounds play behind verses and lyrics.
- Every listening session is recorded to `sessions/<date_time UTC>/` in the app data folder: `audio.wav` (16 kHz mono, header refreshed every 5 s so a crash loses little), `transcript.jsonl` and `slides.jsonl`, for replay and scoring after a service (issue 12, first part).
- Service page: build an order of service (songs, scripture, text/announcements, logo, blackout, sermon), save it, duplicate last week's, and run it live with the arrow keys, Page Down/Up or a presentation clicker. Every item except the sermon keeps the AI off the screen; going live on the sermon starts listening.
- Song library with search by title or lyrics, a plain-text editor, and import from VideoPsalm (agenda `.vpagd` files and songbook `.json`), plain text, OpenLyrics XML and OpenSong XML. VideoPsalm verses keep their slide breaks. Long sections split into slides of at most four lines.
- Songs and services are saved to `library.json` in the app data folder (written atomically, previous copy kept as `library.bak.json`).
- Live keys: B blackout, L logo, Esc clear to logo, H hold, Right/Left next/previous verse, Enter shows the oldest waiting card. Pressing B or L again brings back the slide that was up. Blackout and Logo turn on Hold, where the AI never changes the screen and detected verses wait as clickable cards.
- Projector slide kinds for blackout, logo and plain text (lyrics, announcements). Church name setting on the Theme page replaces the hard-coded "AMC CHURCH".
- Transcription health on the console: Listening, Behind by N s, or Not transcribing with the reason. Whisper failures are logged instead of silently returning empty text (issue 2).
- Streaming partial transcripts. The app transcribes the current sentence every half second while the preacher is still talking. Typical time from a spoken reference to a verse on screen dropped from about 9 seconds to about 1.4 seconds on the synthetic fixtures. A verse fires from partials only when the same chapter and verse appear in two partials in a row.
- Following a reading. While a range such as Matthew 5:1-12 is on screen, the console moves to the next verse when the preacher reads past the current one, and stops at the last verse. It tolerates reading from a different translation.
- Switching translation by voice: "show NLT", "read it in the NIV", "the amplified version says". Commentary such as "in the NIV it says" does not switch. Translations that are not loaded give a clear message.
- Follow-up verses. "Verse 6 says..." shows verse 6 of the chapter the preacher has open. A book named at the end of one sentence joins a chapter named at the start of the next.
- Projector text scales with the screen size. A text-size control (slider on the Theme page, A- and A+ buttons on the console preview) sets the size.
- `small.en` speech model option. It is the default on Mac; `base.en` stays the default on Windows.
- macOS asks for microphone permission (new `Info.plist`). If the input is pure silence for 3 seconds, the operator sees how to fix it.
- Latency harness (`desktop/src-tauri/examples/latency.rs`) that replays fixtures through the real segmenter, whisper and parser in simulated real time. Modes: streaming, legacy and finals, plus `--dump`.
- Harder fixtures: 18 references, 5 voices and accents, simulated sanctuary echo and noise. `run-all.sh` summarises found, wrong and latency per fixture.
- Real-sermon tooling: `redetect` example, scoring, offline summary replay, local LLM summary drafts, and a results page generator. Sermon audio stays out of git.
- Windows `.ico` and macOS `.icns` icons.

### Changed

- New console interface built on shadcn/ui and Tailwind CSS: a top bar with Listen, transcription status, input level and settings; a Live page with a large live screen and big Blackout, Logo and Hold buttons; a Service page with real slide thumbnails and Live and Next screens; a Look page for the projector. Dark and light modes, built-in looks, and any tweakcn.com theme (paste its link or CSS in Settings).
- The projector window and every console preview draw slides with one shared component (`SlideView.tsx`), so the preview always matches the room.
- The Bibles page warns that NLT, NIV, ESV, NASB, NKJV, AMP, The Message and other copyrighted translations need a licence from their owners before import. The link to a third-party collection of copyrighted translation files was removed.

- The summary slide no longer replaces a verse after 60 seconds. A verse stays up until the next one; the summary shows only when the operator presses Summary now.
- Spoken references show the moment two partials agree, without the 600 ms card wait. Quote matches still wait.
- A chapter-only mention ("turn to Mark 2") opens the chapter for follow-ups but shows nothing. Wrong verses on the 10 scored sermons fell from 27 to 16 with no lost catches (issue 1).

- Renamed the app from AMC Preso to Agent HSP (High Speed Projection). New bundle id `com.agenthsp.desktop`. On first launch, speech models and imported translations move over from the old `com.amcpreso.desktop` folder.
- whisper.cpp now runs on the Metal GPU on macOS. The README already claimed this, but builds were CPU only.
- Long segments are cut at the quietest recent moment instead of mid-word.
- The segmenter is a pure, tested struct. One whisper state is reused per listening session.
- Spoken references can repeat after 30 seconds (quotes still wait 3 minutes). They are skipped only when already on screen.
- Quote match threshold raised from 0.55 to 0.62.
- Summary and outline logic moved to `src/lib/sermon.ts` so the offline replay uses the same code.
- The console uses `lookup_live`: final transcripts update the open chapter, partials only read it.

### Fixed

- Videos on the projector failed with NotAllowedError: macOS only lets a window play sound after someone clicks in it, and nobody clicks the projector. The console now plays the video's sound and the projector and previews play muted, kept in step every quarter second.
- Long service item names spilled out of the list; they now wrap to two lines with an ellipsis (the scroll area let rows grow wider than the panel).
- Importing a JSON Bible failed unless it was in the app's own layout. The importer now reads the common layouts ({"Genesis": {"1": {"1": ..}}}, an array of books with chapters, {"books": [...]} with verse objects, and flat verse records), takes the name from the file name ("Bible_NLT.json" becomes "NLT"), gives each import its own id so a second import no longer replaces the first, and accepts files with missing books (at least the New Testament). `cargo run -p preso-core --example check_bible -- file.json` checks a file.
- "Verse 95" and other follow-ups only worked after a spoken reference. A verse shown from the search box, a service reading, history or a voice command now sets the open passage too, and pressing Listen keeps it.
- Upgraded React to 19: the shadcn components pass refs as props, so on React 18 the search boxes could not be focused from code.
- Motion backgrounds no longer jump when the clip restarts: two copies of the clip crossfade over the last second. Thumbnails show a still picture so only the live screen and the projector play video.
- Side panels on the Live, Service and Look pages grew past the window instead of scrolling (grid rows sized to their content).
- Motion backgrounds stood still with a play button: React does not set the video's muted attribute, so WebKit refused to autoplay. Videos are now muted and started by hand, and restarted if anything pauses them.
- "Number thirteen verse twenty six" (the s dropped by the speech engine) shows Numbers 13:26. "Point number one" still shows nothing.
- Chapters read digit by digit: "Psalm one one nine verse five" is Psalm 119:5 and "Psalm one o seven" is 107 (was Psalm 1:1).
- A numbered book split across two transcripts ("... First" / "John four four") shows 1 John 4:4, not John 4:4. Only the words first, second and third join; a trailing "verse 1" does not.
- Stereo and multi-channel inputs, such as a USB mixer feed, are now mixed down to one channel correctly. Silent channels are left out so a voice on one side of the feed is not buried. 16-bit unsigned inputs are also accepted.
- Glued numbers such as "Philippians 413" now read as 4:13 when only one reading is valid.
- Book ordinals ("1st", "2nd", "3rd"), "Micah 6a" as 6:8, and common misspellings such as "Ecclesiast".
- "point number one" no longer matches the book of Numbers. "number" after chapter or verse is skipped.
- Whisper no longer echoes a sample reference from its prompt. Transcripts that are only prompt words are dropped.
- Partials hold a hit while a range is unfinished ("verses 5 and ...").
- Partials cap their token count, so a repetition loop cannot stall them.
- Metal crash on unaligned encoder window sizes (now rounded to 64 frames).
- Quote matches no longer replace a range being read. Quote matching is off while a range is on screen or the line reads the verse on screen.
- "Go back to James chapter 3 verse 3" shows the verse instead of running the "go back" command. Navigation phrases only act when the sentence names no chapter, verse or number.
- A single verse inside the range on screen jumps within the range and keeps following.
- Stop now drops results that were still being transcribed. Empty final transcripts clear the live line.
- Windows installer build failed for lack of an `.ico` icon.

## [0.1.0] - 2026-09-29

First version, released as "AMC Preso".

### Added

- Product and engineering plan (`plan.html`) and project website (`website/`).
- Browser alpha (`alpha/`): verse detection from speech, cue flows, and the two-window layout, with 36 parser tests.
- Native desktop app (Tauri 2 + Rust) with a console window and a projector output window.
- Native audio capture (cpal) and whisper.cpp speech recognition with an energy-based voice detector.
- Rust verse engine (`preso-core`) with the KJV embedded. Parses spoken references, ranges, homophones and corrections, and rejects false hits such as "John the Baptist".
- ASV, WEB and BBE bundled. Import any translation from Zefania, OpenSong or OSIS XML, or JSON.
- Downloads page with links to free translation files.
- Quote matching: say a verse without naming it and the matching verse appears. Uses precomputed MiniLM embeddings of 31,102 verses and a local sentence embedder.
- Output theme designer, with styling generated from any background image.
- Verse history, a 60-second hold, then a live sermon summary slide built from spoken outline cues ("the title of my message is", "point number one").
- Voice commands: "next verse", "previous verse", "jump to verse 15", "show it again".
- Light and dark console themes.
- GitHub Actions workflow that builds macOS and Windows installers on every push to `main`.

[Unreleased]: https://github.com/kbosompem/agent-hsp/compare/v0.5.2...HEAD
[0.5.2]: https://github.com/kbosompem/agent-hsp/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/kbosompem/agent-hsp/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/kbosompem/agent-hsp/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/kbosompem/agent-hsp/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/kbosompem/agent-hsp/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/kbosompem/agent-hsp/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/kbosompem/agent-hsp/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/kbosompem/agent-hsp/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/kbosompem/agent-hsp/releases/tag/v0.1.0
