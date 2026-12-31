# MCP access

The app is also an [MCP](https://modelcontextprotocol.io) server, so an AI assistant can work your boards: `POST /api/mcp`, Streamable HTTP transport, stateless.

## Get a token

Sign in, open the organization menu at the top of the sidebar (or press `⌘K`), choose **MCP access**, and create a token. It is shown once.

A token *is* a session — the same `Session` row a browser sign-in creates, with the same SHA-256 storage, the same 30-day rolling expiry, and the same revocation. Two consequences worth being clear about: it carries your full access to every organization you belong to, and it stays valid as long as it keeps being used. Revoke it on the same page.

## Connect a client

```bash
claude mcp add --transport http flone https://your-flone.example.com/api/mcp --header "Authorization: Bearer <your-token>"
```

Or install this repository as a plugin, which brings the server and a skill that teaches the model how to use it:

```bash
claude plugin marketplace add <this-repo>
claude plugin install flone@flone
```

The plugin's `.mcp.json` reads two environment variables:

```bash
export FLONE_URL=https://your-flone.example.com   # defaults to http://localhost:3000
export FLONE_MCP_TOKEN=<your-token>
```

Any other MCP client works the same way — point it at the endpoint with that one header.

## Agents

Without an agent, everything done over MCP is signed by you. To have it signed by whoever did the work, create an agent under **Settings → Agents**, one per codebase or role, and say which one is calling. Two ways, and the first wins if both are there:

- **In the project's `CLAUDE.md` or `AGENTS.md`.** The Agents page has the text to paste. It tells the assistant to pass `agent: "<agent-id>"`, an argument every tool takes. Use this when one connection serves many projects.
- **On the connection**, as a second header: `X-Flone-Agent: <agent-id>`. Use this when the connection belongs to one project.

The two parts do different jobs. The **token** proves the call comes from you. The **agent id** only says which of your agents is working, so it is not a secret and can be committed. An id that is not one of yours fails the call and changes nothing; it never falls back to your name. So does a blank `agent` argument. A blank `X-Flone-Agent` header is different: it counts as no header, and the call is yours.

As an agent:

- `assignee: "me"` is the agent, in `update_ticket`, `create_ticket` and `search_tickets`.
- It sees the projects you see, including private ones, and stops when you do.
- Its role is `MEMBER` or `ADMIN`, never above yours. It cannot create organizations.
- The Focus tools still use your list, since an agent has no list of its own.
- What it changes goes to your inbox. You get an email only when it assigns you an issue or @mentions you.

Removing an agent stops it at once. The issues and comments it wrote stay, under its name.

## Tools

The whole application, 57 tools. Every one of them is the same Server Action the web UI submits, so the role matrix below is the app's, not a second implementation of it.

| Area | Tools | Who |
| --- | --- | --- |
| Reading | `list_boards`, `whoami`, `get_organization`, `get_project`, `get_board`, `get_ticket`, `search_tickets` | any member |
| Tickets | `create_ticket`, `update_ticket`, `move_ticket`, `move_ticket_to_board`, `delete_ticket` | any member; delete is author/`ADMIN`/`OWNER` |
| Comments | `create_comment`, `update_comment`, `delete_comment` | any member; edit and delete are author/`ADMIN`/`OWNER` |
| Attachments | `create_upload`, `finish_upload`, `delete_attachment` | any member; finishing is whoever started, delete is uploader/agent's owner/`ADMIN`/`OWNER` |
| Boards | `create_board`, `rename_board`, `delete_board` | `ADMIN` or `OWNER` |
| Projects | `create_project`, `update_project`, `delete_project` | `ADMIN` or `OWNER` |
| Workspaces | `create_workspace` | `ADMIN` or `OWNER` |
| Labels | `create_label`, `update_label`, `delete_label` | `ADMIN` or `OWNER` |
| Organizations | `create_organization`, `rename_organization`, `delete_organization` | anyone may create; rename is `ADMIN`+, delete is `OWNER` |
| Members | `add_member`, `set_member_role`, `remove_member` | `ADMIN` or `OWNER`; granting `OWNER` is `OWNER`-only |
| Agents | `create_agent` | `ADMIN` or `OWNER`; change its role and remove it with the member tools |
| Focus | `list_focus`, `add_focus`, `remove_focus` | your own list only |
| Recurring tickets | `list_recurring_tickets`, `create_recurring_ticket`, `update_recurring_ticket`, `reschedule_recurring_ticket`, `set_recurring_ticket_paused`, `delete_recurring_ticket` | any member; delete is creator/`ADMIN`/`OWNER` |
| Documents | `list_documents`, `get_document`, `create_document`, `update_document`, `move_document`, `set_document_shared`, `delete_document` | any member; sharing and delete are author/`ADMIN`/`OWNER`, and delete takes the whole subtree |
| Saved views | `list_views`, `create_view`, `delete_view` | any member; delete is creator/`ADMIN` |
| Site admin | `admin_list_users`, `admin_set_registration`, `admin_set_user_admin` | site administrators |

`delete_project` and `delete_organization` require the caller to echo the project key or organization name exactly, the same confirmation the web forms ask for.

### Attaching a video

A file does not fit in a tool call, so attaching one takes three steps:

1. `create_upload` with the `ticketId`, the `filename` and the exact `size` in bytes. It answers with an `attachmentId` and an `upload` command.
2. Run that command with `FILE` set to the path of the file. It sends the file straight to storage and needs nothing but `curl`:

   ```bash
   FILE=./reel-v3.mp4
   curl -fsS -T "$FILE" -H 'content-type: video/mp4' 'https://…signed address…'
   ```

3. `finish_upload` with the `attachmentId`, and optionally a `body` to say what it is. The file is posted on the ticket as a comment, signed by the agent. With `comment: false` it is only attached, and the `markdown` that comes back can go into the description with `update_ticket`.

Use the same `agent` for both calls. The link works for one hour. Images work the same way. Videos can be up to 1 GB, in MP4, MOV or WebM; **H.264 in an MP4 plays everywhere**, while HEVC does not. To convert one: `ffmpeg -i in.mov -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart out.mp4`.

Files count against the storage of the person the agent works for. `get_ticket` lists what is attached, and `delete_attachment` removes an old version.

Some things are deliberately absent. Signing out would revoke the very token making the call; login, register and creating an MCP token all mint credentials — a caller holding a token is already authenticated, and account creation stays a human act behind the registration flag; and phone verification places a real call, which is not something a model should trigger on someone's handset.

Others are simply not built yet: workflow states and cycles can be read and referred to by name but not created or edited over MCP, and neither can cycle configuration, workspace renaming, notification preferences or pending invitations. The web UI does all of those.

## Verifying it

```bash
FLONE_MCP_TOKEN=<token> bun run mcp:smoke
```

It checks the handshake, that an unauthenticated call is a 401, and that a bad argument comes back as a tool error rather than a transport error. Then it builds a **throwaway organization of its own** — project, two boards, a ticket, a comment — exercises every tool against it, and deletes the organization in a `finally`. Your real boards are never touched, so it is safe to point at production. The three `admin_*` tools are skipped, not failed, when the token does not belong to a site administrator.
