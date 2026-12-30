# tinkazo-mcp

Ask your assistant to draw people from a file. It gets who came out, and you get a receipt that anyone can check on [Stellar](https://stellar.org). It runs on your computer, and Tinkazo does not show it the names of the rest.

[En español](README.es.md)

> You: There are 20 places left and a waiting list in waiting.csv. Draw them, with 10 alternates.
>
> Assistant: There were 130 people. These are the 20, in order, and the 10 alternates. The receipt is in your folder.
>
> You: I did not like it. Do it again.
>
> Assistant: These people were already in draw number 1687, and that is the one that counts.

## Try it without an assistant

It is not on npm yet, so a package with this name there is not ours. With Node 24 and pnpm 11:

```bash
git clone https://github.com/nema1502/tinkazo.git
cd tinkazo
pnpm install
node packages/mcp/demo.mjs
```

It makes up 130 people, draws 20 places and 10 alternates on the test network, asks for it again and checks the receipt. It takes about a minute and needs no account and no key.

## Add it to your assistant

The demo already built it. If you skipped it, run `pnpm --filter "./packages/mcp" build`. Most programs that speak MCP take this in their settings:

```json
{
  "mcpServers": {
    "tinkazo": {
      "command": "node",
      "args": ["/path/to/tinkazo/packages/mcp/dist/tinkazo-mcp.js", "--folder", "/path/to/your/lists"]
    }
  }
}
```

It only reads lists from that folder (`.csv`, `.tsv`, `.txt` and `.xlsx`), and saves the receipts there.

Start the file with a row of headers, or right away with the names, one person per line. A first name and a surname in two columns are put together. If it is not clear which column has the names or a name is there twice, it says so when it reads the file, with the line to fix. If something on the list needs your eye, it is not sealed in that same request: the assistant gets the warning first, to tell you. Leave no title above the names: it warns about the ones it recognizes, but it does not recognize them all, and one that stays is in the draw as a person.

**Permitted use:** entering is free, and so is having more entries. Do not use it for a draw where people pay to be in or to have more chances.

## What the assistant can do

- `search` looks up what there is.
- `execute` runs a short program that draws or reads Stellar. The program runs in a closed box: no network, no files, 50 seconds at most, because many assistants stop waiting after a minute. A draw takes a little longer, so the assistant usually asks twice: the list stays sealed in between.
- `check` says if a draw is genuine, yours or from someone else, and what that does not prove. It also says if someone had more chances than the rest. It takes the receipt file or its whole link. If someone changed the page in the file, such as the names of the winners, it does not take it as good. Of a link on its own it checks only the link, not the message it came in. A short link (`tinkazo.app/c/...`) has to be opened in a browser first.

### Looking up games from source

Game tools are off by default. The command line still offers the same three tools. If you integrate `createServer` from source, pass the game IDs the account can use in `games`. The server only shows those also visible in the selector. It does not accept permissions from the assistant or sign in.

- `list_games` shows names, descriptions and limits.
- `get_game` accepts `{"game":"Llama race"}` or `{"game":"race"}`. If several games match, ask which one the person wants.
- `recommend_games` with `{"entries":20,"winners":2,"alternates":1}` compares games for three places. `entries` is the total number of entries, not of people: someone with three counts as three. `status` says how well each game fits, by the same rule as `recommendGames` in the SDK. Only `incompatible` rules a game out. Ask before changing a choice.

None of these queries need participant names, save data or seal a draw.

## Nobody draws until they like the result

Asking for the same draw again gives the same people. Another draw with people who were already in one needs a reason and your yes. It counts people and not lists, while it is open: it asks when half of the shorter list comes back, or five people, or someone who was already in two draws, however many new names come with them. It goes by the names, and by the name, the email, the phone or the document each person has in their line of the file, so drawing by email instead of by name does not get around it, not even if the file has one more column. Other people with the same names count too, and you can say so in the reason. Two draws that share half of the shorter list or more, such as a second prize you approved, count as one there. Other chances for the same people count as another draw. If your assistant's program can ask you, it asks you there. If not, you say yes in your own terminal:

```bash
node /path/to/tinkazo/packages/mcp/dist/tinkazo-mcp.js approve
```

The reason is written in the public receipt. If you say no, it does not ask again about that list, nor about another one with half of the same people, until you open it again. A list with only the others, who were never in a draw, can still be drawn. If fewer than half come back, it can be another group, so it goes by the rule above: with five people or more, or with someone who was already in two draws, it asks once more. With fewer than that it draws without asking. After a second no, it stops asking about the ones who came back. When it reads a list with enough of those people to ask you, it tells the assistant right then that you already said no. If the list was read before that draw, it says so together with who came out. If only a few come back, it says so when the draw is asked for. The question says how many of the people were already in a draw, and if someone has more chances than the rest.

If the network already has a draw of your list and its receipt is not in your folder, it does not take it as yours: someone else who has the list may have sealed it. It tells you, and a new one needs your yes too. While it is open it remembers those people, as with its own draws: changing a name does not make it a new list.

## What it does not do

- **It does not seal official draws.** Only on the test network, which is erased from time to time. For a real prize, do it yourself at [tinkazo.app](https://tinkazo.app). The assistant can leave the exact list in a file of your folder and tell you the steps, and you upload it there.
- **It does not limit how many times each person can ask, give out codes, or let someone else pay the network fee.** That comes in a later version.
- **It does not go past 32 places** in one draw, counting alternates. With the list it leaves for you to upload to the site you can ask for up to 300, counting alternates too.
- **It cannot take back what the assistant already saw.** If you pasted the list in the chat, or the assistant can open files by itself, it can see the names and so can the company that runs it. What Tinkazo promises is this: it does not show the assistant the list, only who came out, and it does not send the list to any server.
- **It does not hide people who came out.** An order, or as many winners as people, shows the assistant everyone. If you choose the column with the emails, what it sees are emails.
- **It does not accept anyone in your event.** It tells you who came out. You accept them where you manage the event.
- **It does not catch everything after a restart.** While it is open, it recognizes a list with a few people changed, or with the names written with other signs or in small or circled letters. It does not recognize a list the assistant wrote with a letter changed in every name, or with letters that only look the same, such as small capitals or those of another alphabet. Once closed, it only recognizes exactly the same list, among the latest 98 draws of the network. A draw picked up by its number is remembered by the names in its receipt and not by the lines of the file, so the same people by email would pass if the file no longer has the names. The same people with other filler would pass as a new list. So would a draw from another program. Each one stays public on the network.
- **It is not a lock against an assistant with full control of your computer.** One that can type in your terminal could also type your yes.
- **It does not hide the list from whoever has the receipt.** The file carries all the names. Share it with whoever may see them.
- **The page at tinkazo.app shows alternates as winners**, all in one list and in order. The receipt file shows them apart.
- **It does not mix more entries with several different winners yet.** When someone has more entries, a draw has one winner and no alternates, unless the same person can win twice.
- **A program written on purpose to hang can leave it stuck.** Close it and open it again: the draws already sealed are not lost.

## How much the assistant reads

Counted with the `o200k_base` encoding of `gpt-tokenizer`, on December 24, 2026. Your assistant may count a little differently.

| | Tokens |
| --- | --- |
| The three tools, always loaded | 525 |
| Each search | 100 to 950 |
| A list of 190 people, if the assistant read it | 2,279 |
| What it gets instead | 25 |
| 43 events of the network, read one by one | 6,632 |
| The program that counts them, and its answer | 169 |

It saves a lot when there is much to read. For one short draw, sealing and drawing with a program does not save anything compared to two ordinary tools.

MIT
