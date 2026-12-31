---
name: flone
description: Read and update Flone boards, tickets and comments through the flone MCP server. Use when the user mentions their board, a ticket, a ticket ref like PROJ-12, a backlog, a sprint column, or asks to file, move, assign, prioritise, comment on or close work items.
---

# Flone

The `flone` MCP server exposes one person's boards. Every call acts as the
owner of the token, or as one of their agents (below), and can only reach organizations they belong to — there is no
admin mode and no way to see another tenant.

## Setup

The server needs two environment variables where the client runs:

```bash
export FLONE_URL=https://your-flone.example.com   # defaults to http://localhost:3000
export FLONE_MCP_TOKEN=<token from the app>
```

Get the token from the running app: account menu (bottom of the sidebar) →
**MCP access** → *Create token*. It is shown once. If a tool returns
"You are signed out", the token was revoked or has expired — mint a new one.

## Acting as an agent

If this project's `CLAUDE.md` or `AGENTS.md` gives a Flone agent id, pass it as
`agent` on **every** call, reads included. The work is then signed by that agent
and its owner is told about it. Without it, everything is signed by the person.

- `"me"` is whoever is acting: `update_ticket` with `assignee: "me"` takes an issue, `search_tickets` with `assignee: "me"` lists what was given to you.
- "You have no agent …" means the id is wrong. Say so rather than carrying on without it.
- `create_agent` makes a new one, for an ADMIN or OWNER who asks. It returns the text to save in the project.

## Working with it

Ids are opaque cuids and must never be guessed. Get them from a read first:

| Read | Gives you |
| --- | --- |
| `list_boards` | The whole tree: organizations → workspaces → projects → boards. Start here. |
| `whoami` | Who you are acting as. |
| `get_organization` | Members and agents with their `membershipId`, and the org's projects and boards. |
| `get_project` | A project's workflow states, labels, boards and cycles — the vocabulary every write below refers to by name. |
| `get_board` | A board's issues, plus who can be assigned. |
| `get_ticket` | One issue in full, with `commentId`s and its files' `attachmentId`s. |
| `search_tickets` | Substring match on title and description across every project, or open issues by `assignee`. |

Then act. Everything the web app can do is here:

- **Issues** — `create_ticket`, `update_ticket`, `move_ticket` (sets status; `position` 0 puts it on top, omit to append), `move_ticket_to_board`, `delete_ticket`.
- **Comments** — `create_comment`, `update_comment`, `delete_comment`.
- **Files** — `create_upload`, `finish_upload`, `delete_attachment`. See below.
- **Boards** — `create_board`, `rename_board`, `delete_board`.
- **Projects** — `create_project`, `update_project`, `delete_project`. **Workspaces** — `create_workspace`.
- **Labels** — `create_label`, `update_label` (rename or recolour), `delete_label`. Per-project and shared by everyone in it.
- **Organizations** — `create_organization`, `rename_organization`, `delete_organization`.
- **Members** — `add_member` (by email; they must already have an account), `set_member_role`, `remove_member`.
- **Recurring tickets** — `list_recurring_tickets`, `create_recurring_ticket`, `update_recurring_ticket`, `reschedule_recurring_ticket`, `set_recurring_ticket_paused`, `delete_recurring_ticket`.
- **Focus** — `list_focus`, `add_focus`, `remove_focus`. The token owner's own starred issues, spanning projects. Private to them; changing a status is still `move_ticket`.
- **Saved views** — `list_views`, `create_view`, `delete_view`.
- **Site admin** — `admin_list_users`, `admin_set_registration`, `admin_set_user_admin`. These govern the *instance*, not any organization, and only work for a site administrator.

`update_ticket` takes any combination of title, description, `priority` (NONE/LOW/MEDIUM/HIGH/URGENT), `dueDate` (YYYY-MM-DD), `assignee` (`"me"`, a member's email or an agent id), `board`, `cycle`, `labels` and `parent`. Omitted fields are untouched; an empty string clears the nullable ones, and `labels` REPLACES the whole set. Status is not here — it is `move_ticket`.

## Attaching a video or an image

1. `create_upload` with `ticketId`, `filename` and `size` (exact bytes: `stat -c %s file`, or `stat -f %z file` on macOS).
2. Run the `upload` command it returns, with `FILE` set to the file's path. It needs only `curl`.
3. `finish_upload` with the `attachmentId`, and a `body` saying what it shows. This posts it as a comment, where it plays in the page.

Pass the same `agent` to both calls. To put it in the description instead, call `finish_upload` with `comment: false` and add the returned `markdown` with `update_ticket`.

- Videos: MP4, MOV or WebM up to 1 GB. H.264 in an MP4 plays everywhere; convert HEVC first. Images: up to 10 MB.
- Replacing an old version? `delete_attachment` it, after asking. Files count against the owner's storage (10 GB by default), and "There is no room for this file" means it is full.

## Recurring tickets

A template that creates a pre-filled issue on a schedule — `DAILY`, `WEEKDAYS`,
`WEEKLY` or `MONTHLY`. There is no "once": for a single pre-filled issue, use
`create_ticket`.

- `runAt` is a **wall clock** (`2026-08-20T09:00`), not an instant, and it must be in the future. It is read as UTC unless you pass `tzOffsetMinutes` — the offset `getTimezoneOffset()` reports, so Berlin in summer is `-120`. The same offset decides which days count as the weekend for `WEEKDAYS`.
- The description is the **living checklist**. `update_recurring_ticket` changes what every *future* issue says and never touches ones already created — that is the intended way to refine a recurring process, so prefer it over deleting and recreating.
- `set_recurring_ticket_paused` is the right way to stop one temporarily; it keeps everything written into the template. Resuming always schedules into the future, so a template paused for a month does not create a backlog.
- Issues it creates are **ordinary issues**. `get_ticket`, `create_comment` and `move_ticket` all work on them, and nothing links them back to the template.

## Conventions

- A ticket's human-facing name is its `ref`, e.g. `PROJ-12`. Say that to the user, not the id.
- Every result carries a `url` — a path on the Flone app. Offer it when reporting what changed.
- **Ask before deleting anything.** Deletes cascade: a project takes its boards and issues, an organization takes everything. Deleting a *board* is the exception — its issues survive and simply lose the board chip. `delete_project` and `delete_organization` also require you to echo the key or name exactly — that guardrail is there to make the deletion deliberate, so treat needing it as a reason to confirm with the user, not a puzzle to solve.
- Making several changes to one issue? One `update_ticket` call, not four.
- **Status belongs to the project, not to a board.** Each project owns its workflow states — by default *Backlog*, *Todo*, *In Progress*, *In Review*, *Done*, *Canceled* — and an issue has exactly one, which every board and list reflects. `get_project` lists them; `move_ticket` sets one by name. A board is an optional grouping chip, and an issue need not be on one.
- Labels can be created: if the one you need does not exist, `create_label` it rather than filing the issue untagged. Deleting one is not reversible and untags every issue that carried it, so confirm first — the result tells you how many issues it affected.
- Workflow states and cycles can be read and referred to by name, but not created or renamed here yet.
- Permission errors are honest. "You don't have permission to do that" means the token's owner genuinely lacks the role — a MEMBER cannot create projects or delete other people's tickets. Report it; don't try another tool to route around it.
