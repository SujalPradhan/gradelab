# GradeLab

Colour grading in the browser, with an agent that moves the same controls you do. The grade runs on your GPU (WebGL2). FFmpeg reads the original file at 16 bit and writes the export. Everything runs on your computer.

## Start

Needs Node 20.12+, FFmpeg (with ffprobe) and Chrome or Edge.

    npm install
    npm start            # then open http://localhost:4600

## Connect an agent

Any one of these is enough. Pick it in the menu next to **Ask**.

| Agent | Set up |
|---|---|
| Claude Code CLI | Install it and run `claude` once to sign in |
| Codex CLI | `npm i -g @openai/codex`, then `codex login` |
| Microsoft Foundry, Claude deployment | Copy `.env.example` to `.env`, fill in the first block |
| Microsoft Foundry, OpenAI deployment | Same file, second block |
| Anthropic API key | Same file, third block |

Restart after editing `.env`. Keys stay in the local server and never reach the browser.

The agent can only return values for the listed controls. They are checked and clamped, and it has no way to edit files or generate pixels. When "Send the current frame" is on, one still (before and after) goes to the provider you picked, up to twice per request. The video itself is never sent.

## Command line and headless

    node cli.mjs render in.mp4 out.mp4 --preset "Bronze gym" --set veins=1.4
    node cli.mjs render in.mp4 out.mp4 --ask "moody, strong forearm veins" -a claude-cli
    node cli.mjs still in.mp4 frame.jpg --at 22
    node cli.mjs set bgLight=0.5       # changes the open browser tab live
    node cli.mjs agent "warmer skin"   # same, through the agent
    node cli.mjs params                # every control and its range

Because of `set`, `get` and `params`, Claude Code or Codex can also drive the open tab from a terminal: ask them to run these commands.

## Tips

- New clip: the black and white points are set automatically. Then use **Show skin**; if the wrong things light up, use **Aim at subject**, *Skin floor* and *Skin sensitivity*. The starting values suit a gym mirror shot with a wooden ledge below the waist. Set *Skin floor* to 1 for other framings.
- Double-click a slider's name to reset it.
- `work/` holds uploads, previews and exports. Delete it whenever you like while the app is stopped.

`npm test` runs the checks.

## Hosted version

The page at the top of this repository (`index.html`) is the same editor with no server: decoding, grading and export all happen in the browser. GitHub Pages serves it at https://sujalpradhan.github.io/gradelab/, and any other static host works too.
Run it locally with `npm run site`, then open http://localhost:4800.

It opens on the flat beach clip. **Try a sample clip** under the picture swaps in one of four clips, and the suggestion buttons (or **Surprise me**) show the assistant at work in one tap. When the assistant is off or busy they replay a saved look, so the idea always comes across. **Before / after** shows a line on the picture you can drag.

### The assistant on the hosted page

Visitors don't sign in or paste anything. The page talks to a small server, `api/grade.js`, that holds one AI Pipe token, sends only GradeLab's own prompt and keeps everyone within limits: 12 requests per visitor per hour (one Ask uses up to 2) and 300 a day for everyone, both changeable. The counts reset if the server restarts, so AI Pipe's weekly budget on the token is the hard stop. Until the server is set up, the suggestions replay saved looks and the Ask box is off.

Set it up once on Vercel:

1. At vercel.com, **Add New → Project**, import this repository, and deploy it as is (no build settings needed).
2. In the project's **Settings → Environment Variables**, add `AIPIPE_TOKEN` with your token from https://aipipe.org/login, then **Redeploy**.
3. Put the project's address in `config.js` (`SERVER='https://your-project.vercel.app/api/grade'`) so the GitHub Pages copy uses it. The Vercel copy finds it by itself.

AI Pipe tokens last 7 days, so paste a fresh one into `AIPIPE_TOKEN` each week and redeploy. When it runs out, the page says the assistant is resting and replays saved looks. Optional settings: `PER_HOUR`, `PER_DAY`, `ALLOWED_ORIGINS`, `MODEL`.

On claude.ai the page uses the visitor's own Claude plan instead.

The sample clips are in `samples/`: a beach and a rocky shore from [Shotstack test media](https://github.com/shotstack/test-media) (CC0), the same beach made flat like log footage so the full grade shows, and a portrait from [Intel IoT DevKit sample videos](https://github.com/intel-iot-devkit/sample-videos) (CC BY 4.0). `samples/SOURCES.md` lists what was changed; the page credits them under the gallery.

The assistant shows its own cursor while it works and drags each slider it changes. Press Escape, or touch the controls, to skip the animation.
