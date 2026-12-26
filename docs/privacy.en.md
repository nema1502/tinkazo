# What we store, and where

[En español](privacidad.md)

This is a summary of the main things. The [terms](https://tinkazo.app/terminos.html?lang=en) are the full version, and they are what counts.

## On Stellar, in public

The fingerprint of the list, how many people are on it, how many win, the title or prize you wrote, the time of the seal, the address of whoever sealed it and the places that won. **Never the names.**

The title is public and cannot be erased, so don't write a person's name in it.

## In the link that checks a draw

The whole list. The page needs the names to redo the draw. In the long link they travel after the `#`, a part browsers don't send to any server.

**Whoever has the link, a photo of it or its QR code can read the list.** Share it only with people who may see those names.

## In our services

| What | How it is kept | Until when |
|---|---|---|
| A short link, made when you share a draw or show the result in full screen | A copy encrypted in the browser. The key travels only in the link, so Tinkazo can't read it | It doesn't expire, so the draw can be checked again. We delete it if you ask |
| A live night | The list and where the event is, encrypted the same way | When the organizer ends it, or twelve hours after the last draw. If their page was closed by then, the next time they open Tinkazo in that browser. If they never come back, until someone asks us to delete it |
| A named link | The service doesn't know which name it is. Anyone who knows the name, or guesses it, can open it | The name stops working 30 days after the last visit. Each finished draw at an event with a name also leaves an encrypted copy of the event's lists, and those copies don't expire. Removing the name or deleting the event doesn't delete them. We can delete a copy if you send us its link |
| A team sign-up with a coupon | The names of the team and its members, encrypted. The service only sees the public address of the account that gets the coupon | 10 hours after it opens, at most |
| A company campaign | The account and the encrypted name of each person who signed up | 24 hours at most, or 7 days if a prize in digital dollars is still on its way |
| Signing up for a campaign with Google | When the sign-up screen says so: the person's email, name, photo and Google identifier. **Tinkazo can read these.** Whoever organizes doesn't get the email or the photo | Until the person asks us to delete it |
| The name and email of whoever signs in to run draws, in Live mode | The sign-in window says so first. They are encrypted, and only the Tinkazo team sees them. Also the language, whether it was a phone or a computer, and when they signed in. News go only to those who ask for them | Until the person asks us to delete them. Once deleted we don't keep them again, unless they ask for news |
| A device set up to seal | Codes made from the organizer's Google identifier and email, not the readable values, and when each device sealed | Part of it is deleted after 35 days. The rest has no expiry |

## Counting visits

The site counts visits with Vercel Web Analytics, without cookies. Before counting, it cuts every address down to its path, so no list and no name goes out ([src/analytics.ts](../src/analytics.ts)). It also keeps daily totals of what people do on the site and reports of what failed, without names, lists or accounts.

Vercel and Cloudflare host the site and its services. Like any host, they see the IP address of each request.

Pollar runs the accounts that hold digital dollars. When you sign in to one of those accounts, Pollar gets your name, email and photo from Google and keeps the account's key. That happens in Test mode, when you organize a company campaign, for a team or a prize, and when a campaign creates an account for you. If you sign in with your email instead of Google, Pollar gets that email and keeps the key, in Official mode too. Tinkazo never sees that key. The [terms](https://tinkazo.app/terminos.html?lang=en) have the detail.

## To have something deleted

Write to hola@tinkazo.app. What is on Stellar can't be deleted by anyone, which is why names don't go there.

The risks behind each of these are in the [threat model](threat-model.en.md).
