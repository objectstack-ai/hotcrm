---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

The Service and Marketing apps are hidden (#3303). Hidden, not removed: every case, knowledge article, campaign and campaign member stays, nobody's rights change, and a link to a record still opens it.

**What leaves the screen**

- The **Service** and **Marketing** apps, from everybody's home page, **All apps** and app switcher. A service agent or service manager is left with **Expenses**, a marketing user with **Sales** and **Expenses**.
- The **Cases** tab on accounts and contacts, and the **Campaign Members** tab on leads and contacts.
- **Campaign** on an opportunity. Converting a lead still fills it, and the campaign's figures still count the deal.
- **Add to Campaign** for an administrator. Marketing users keep it.

**What keeps running:** case escalation, the hourly SLA check, the completion of ended campaigns, the public support form and the web lead form.

**Before you upgrade, on each installation:** count in **Service → Cases** the cases whose **Origin** is **Web** and the cases of the last 90 days, and in **Marketing → Campaigns** the campaigns of the last 90 days.

- **None of them:** after the upgrade, switch **Contact Support** off in **Setup → Integrations & Developer → Public Forms**. Left on, a visitor can send a case that nobody has a list for.
- **Some:** the team still uses the app. Tell the HotCRM maintainer before you upgrade, and bring the app back right after it.

**Bringing an app back:** the platform administrator runs a short script once, in the browser. App Studio shows a hidden app but cannot switch it on. The script and the steps are in the Admin Manual, *Go-Live Checklist*, and at [Service and Marketing are hidden](https://hotcrm.com/docs/administration/modules#hidden-apps). The tabs and the opportunity's Campaign stay hidden.
