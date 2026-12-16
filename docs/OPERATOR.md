# Running a service with Agent HSP

A checklist for the person at the projection desk. Keep it next to the laptop.

## The week before

1. Install the latest build. On a Mac, open the `.dmg`, drag Agent HSP to Applications, then open it once from Applications (right-click, Open, if macOS warns).
2. Allow the microphone when macOS asks. If you missed the prompt: System Settings, Privacy & Security, Microphone, turn on Agent HSP.
3. Open the Settings page (top bar, after Bibles). The console's own colours are at the top, under "App look":
   - Speech model: "Nemotron" on a Mac (fastest; works offline). Press Load and wait for "ready". "Deepgram" also works if you have a key and good internet; `small.en` is the fallback. Deepgram charges for every minute it hears, so it pauses after 10 quiet seconds (not billed; it picks up again when someone speaks), stops and saves the session after 5 quiet minutes, and asks "Still listening?" every hour (no answer in 5 minutes stops it). Press Listen and choose "Continue the same service" to carry on.
   - Audio input: the sound desk feed (USB from the mixer) if you have one, else the laptop microphone.
4. On the Look page, pick a background, set the church name and choose "Verses per slide" (As many as fit puts John 3:16-17 on one slide). Pick backgrounds while you have internet; they download once and then work offline.
5. On the Service page, import songs (VideoPsalm `.vpagd` or songbook `.json`, OpenLyrics, OpenSong or plain text) and build the order of service. Use Duplicate to start from last week.

6. To move a service to the church laptop: on the Service page, open the ⋯ menu next to the service name and choose "Export bundle for another computer". On the other laptop choose "Import a service…". The bundle carries the songs, the look and the background. "Export for this computer" is a smaller file for backups on the same laptop.

7. Media page: search YouTube or add files into the five folders. Click a result's picture (or a library item's eye button) to preview it on this computer before you download or show it; the preview starts with the sound off. On the Service page, add Video or Audio items, or give any item "Background audio" (for example piano under the prayer topics); it keeps playing across items until an item says "fade out and stop" or you press Fade out on the player bar.

8. NDI® output to the livestream (optional; NDI® is a registered trademark of Vizrt NDI AB, see https://ndi.video). On the computer running Agent HSP, install the free NDI Runtime (Mac: http://ndi.link/NDIRedistV6Apple, Windows: http://ndi.link/NDIRedistV6) or NDI Tools from https://ndi.video/tools. Then Projector menu (top right), under "NDI output", tick "Output" (the slide as the room sees it) and/or "Lower third" (verses and lyrics in a band at the bottom, the rest transparent so the switcher can key it over a camera). In vMix, OBS (with the DistroAV plugin) or ProPresenter on the same network, add the NDI source "<this computer> (Agent HSP Output)" or "(Agent HSP Lower third)". The menu shows how many receivers are watching. A motion background moves on the stream when ffmpeg is installed (the same ffmpeg HD video downloads use); without it the stream shows its still picture. A media video played as a slide goes out as black for now.

9. Bibles page, "Preacher's books": import Dag Heward-Mills's books once. On dagbooks.org choose English, then "Download All Books" (it asks for your name and contact details), and import the zip file with "Import books". The books stay on this computer.

## Sunday, 30 minutes before

1. Connect the projector. Click Projector (top right), "Which display is which?" to see each display's number, then pick the projector's display under "Fill a display". Double-clicking the projector also fills its display or turns it back into a window.
2. Open the service on the Service page. Click through each item once to check the slides.
3. Press Listen and speak a test reference ("John 3 16"). The top bar should say LISTENING in green and the verse should appear. Press B to black out again.
4. Check the level bar moves when someone speaks at the pulpit. If the status turns red (NOT TRANSCRIBING), see "If something goes wrong".

## During the service

- To watch the projector from your phone: Projector menu (top right), tick "Phone view", and scan the QR code with the phone's camera (or type the address shown). The phone must be on the same Wi-Fi as this computer. The page shows the projector picture within a second of each change, the verse reference, and whether the app is listening or on Hold. Tap once to keep the phone awake; turn it sideways for full screen. The first time, macOS may ask whether Agent HSP may accept incoming network connections: choose Allow. It is watch-only: nothing on the phone can change the screen.

| Key | What it does |
|---|---|
| → or Page Down | Next slide (a presentation clicker works) |
| ← or Page Up | Previous slide |
| B | Blackout. Press again to bring the slide back |
| L or Esc | Logo screen. Press L again to bring the slide back |
| H | Hold: the AI cannot change the screen; detected verses wait as cards |
| Enter | Show the oldest waiting card |
| U | Undo: take down the last verse and put back what was there |

- Voice commands the preacher can use: "next", "next verse", "keep going" or "next one", "previous verse", "next chapter", "previous chapter", "jump to chapter 2", "go to chapter 4 verse 5", "go to verse 20", "verse 95" or "go to 11" (in the chapter on screen), "show it again", "read it in the Berean" (that translation then stays until another is asked for or chosen). They do nothing while Hold is on.
- **"HSP, wrong"** (or "HSP, no") from the pulpit means "that's wrong": the last verse comes down and the previous slide comes back. Other instructions work the same way: "HSP clear the screen", "HSP next", "HSP John 3:16". This works even under Hold. A bare "HSP" does nothing, because preachers also use it as the operator's name ("where's my HSP?").
- "Clear the screen" or "clear the board" shows the Logo screen with no text. Press L to bring the slide back.
- Songs, readings and announcements: only you change the screen. The AI is held.
- Sermon: going live on the Sermon item turns Hold off and starts listening. Verses the preacher names go up on their own. Press H if you want to approve each one.
- A list of readings ("John 3:16, Romans 10:9 and Ephesians 2:8", named within a few seconds of each other): the first goes up and the rest wait under "Readings named" on the Live page. Each goes up when he names it again, starts reading it, or says "next scripture", or when you click it. The X clears the list; a new service starts it empty.
- "What is the meaning of master?", "define covetousness", or a word spelled out ("M-A-M-M-O-N"): a definition slide goes up with the everyday meaning, the Bible-dictionary entry and the Greek or Hebrew words behind it. Any new verse replaces it; U brings back what was up. Under Hold it is not shown.
- A wrong verse: press B, or just let the next verse replace it. "Turn to Mark 2" alone does not change the screen; "Mark 2 verse 5" does.
- The summary slide goes up on its own when the preacher has left a verse to teach: the verse has been up two minutes, he has not read from it for a minute, and he is still talking. It does this once per verse, never under Hold or while a range is still being read, and any new verse takes over. "Summary now" puts it up at any time. With the AI summary on, it shows the AI's points and updates when they do.
- Book quotes: when the preacher quotes one of the imported books ("Daddy says...", "Bishop always says..."), a "book quote" card shows the book's words under Detected verses. It never goes up by itself: press "Show on screen" to put it up with "Dag Heward-Mills" and the book's name, or the X to dismiss it.
- AI summary (Settings, "AI summary"): an AI service writes the sermon's outline as it goes: title, big idea, and each point with its verses, under Sermon notes, every minute or two. Click a verse there to show it. Any OpenAI- or Anthropic-compatible service works (z.ai, Claude, OpenAI, or Ollama or LM Studio on this computer); "Save and test" checks the connection. Early outlines change as the sermon's structure becomes clear. With books imported, the AI also sees the book chapter closest to the sermon and words a point the way the book does when he followed it; verses he named but you did not show can appear in the outline too.

## If something goes wrong

- **Status says NOT TRANSCRIBING or BEHIND:** press Stop, then Listen. If it keeps happening, choose `base.en` in Settings (faster) and Listen again. You can still show verses by typing in "Find a verse" on the Live page.
- **Nothing is heard:** check the audio input in Settings and the microphone permission.
- **The app closes:** open it again. It puts the last slide back on the projector and the Service page remembers where you were.
- **The projector window closes or gets lost:** the Projector button turns red if it closes. Press P (or Projector, "Bring to front") to bring it back with the current slide; "Reload" if it looks stuck; "Bring back as a window on the main screen" if it is on a display you cannot see.
- **A motion background does not move:** it starts by itself now, also under macOS Low Power Mode, which used to need a click on the projector.

## After the service

Press Stop. The recording is saved in a folder named by date and time, with four files: `audio.m4a` (the recording, about 21 MB an hour; `audio.wav` on Windows), `transcript.txt` (everything that was heard, with times), `summary.md` (with the AI summary on: the AI's final outline of the whole sermon, written a few seconds after Stop; otherwise the simple outline and key lines) and `verses.md` (only the verses shown, with times, and any book quotes recognized). Settings, "Open recordings folder", takes you there. On a Mac it is `~/Library/Application Support/com.agenthsp.desktop/sessions/`.

If you press Listen again within a few hours, the app asks whether it is the same service (it keeps adding to the same recording) or a new one. Send the folder to the developers if a verse was missed or wrong; it lets us replay the service exactly.
