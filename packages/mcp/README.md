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

**Permitted use:** entering is free, and so is having more entries. Do not use it for a draw where people pay to be in or to have more chances.

## What the assistant can do

- `search` looks up what there is.
- `execute` runs a short program that draws or reads Stellar. The program runs in a closed box: no network, no files, three minutes at most.
- `check` says if a draw is genuine, yours or from someone else, and what that does not prove.

## Nobody draws until they like the result

Asking for the same draw again gives the same people. Another draw with people who were already in one needs a reason and your yes. If your assistant's program can ask you, it asks you there. If not, you say yes in your own terminal:

```bash
node /path/to/tinkazo/packages/mcp/dist/tinkazo-mcp.js approve
```

The reason is written in the public receipt.

## What it does not do

- **It does not seal official draws.** Only on the test network, which is erased from time to time. For a real prize, do it yourself at [tinkazo.app](https://tinkazo.app). The assistant can leave the exact list in a file of your folder and tell you the steps, and you upload it there.
- **It cannot take back what the assistant already saw.** If you pasted the list in the chat, or the assistant can open files by itself, it can see the names and so can the company that runs it. What Tinkazo promises is this: it does not show the assistant the list, only who came out, and it does not send the list to any server.
- **It does not accept anyone in your event.** It tells you who came out. You accept them where you manage the event.
- **It does not catch everything after a restart.** While it is open, it recognizes a list with a few people changed. Once closed, it only recognizes exactly the same list, among the latest 98 draws of the network. The same people with other filler would pass as a new list. So would a draw from another program. Each one stays public on the network.
- **It is not a lock against an assistant with full control of your computer.** One that can type in your terminal could also type your yes.
- **It does not hide the list from whoever has the receipt.** The file carries all the names. Share it with whoever may see them.
- **The page at tinkazo.app shows alternates as winners**, all in one list and in order. The receipt file shows them apart.
- **It does not mix more entries with several different winners yet.** When someone has more entries, a draw has one winner and no alternates, unless the same person can win twice.
- **A program written on purpose to hang can leave it stuck.** Close it and open it again: the draws already sealed are not lost.

## How much the assistant reads

Counted with the `o200k_base` encoding of `gpt-tokenizer`, on December 24, 2026. Your assistant may count a little differently.

| | Tokens |
| --- | --- |
| The three tools, always loaded | 458 |
| Each search | 100 to 750 |
| A list of 190 people, if the assistant read it | 2,279 |
| What it gets instead | 25 |
| 43 events of the network, read one by one | 6,632 |
| The program that counts them, and its answer | 169 |

It saves a lot when there is much to read. For one short draw, sealing and drawing with a program does not save anything compared to two ordinary tools.

MIT
