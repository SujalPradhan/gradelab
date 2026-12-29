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

It opens on the flat beach clip. **Try a sample clip** under the picture swaps in one of four clips, and the suggestion buttons (or **Surprise me**) show the assistant at work in one tap. With no AI connected they replay a saved look, so anyone can try it before signing in. **Before / after** shows a line on the picture you can drag.

**Connect AI** (top right) offers, outside claude.ai:

- **Sign in with AI Pipe**: goes to aipipe.org and comes back signed in, no copy and paste. Tokens last 7 days; the page says when one has expired.
- **Sign in with OpenRouter**: the OpenRouter PKCE flow, which creates a key on the person's own OpenRouter account.
- **Use my Claude plan**: opens the claude.ai copy of GradeLab, where the assistant runs on the visitor's own Claude plan.
- **Paste a key**: an AI Pipe token, or an OpenAI, OpenRouter or Anthropic key. Spaces, quotes and a leading "Bearer" are removed, and the kind of key is detected.

Keys stay in that browser and are never part of the files. Plain model names go to OpenAI (through AI Pipe for AI Pipe tokens), `provider/model` names to OpenRouter.

Sign in with ChatGPT is not offered: as of December 2026, using a ChatGPT plan from another app is open to selected partners and to open-source apps that run on the user's own computer, not to hosted pages.

The sample clips are in `samples/`: a beach and a rocky shore from [Shotstack test media](https://github.com/shotstack/test-media) (CC0), the same beach made flat like log footage so the full grade shows, and a portrait from [Intel IoT DevKit sample videos](https://github.com/intel-iot-devkit/sample-videos) (CC BY 4.0). `samples/SOURCES.md` lists what was changed; the page credits them under the gallery.

The assistant shows its own cursor while it works and drags each slider it changes. Press Escape, or touch the controls, to skip the animation.
