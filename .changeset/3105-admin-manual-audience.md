---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

The Admin Manual opens for an organization's administrators without a HotCRM permission set (#3105).

- **Who gains it.** FROM: only holders of HotCRM's **System Administrator** set read the Admin Manual, so the owner of an organization that installed HotCRM from the marketplace, and the account that set up a self-hosted server, met a refusal page. TO: everyone who may open **Setup** reads it: the organization's owner and admins, and the platform administrator.
- **Who loses it.** Someone who holds **System Administrator** and is a plain member of the organization no longer reads it, and does not see it under **Help**. They could not open Setup, where the go-live steps are taken, but they could follow the manual's **Importing Data** page, and still can import: the [import guide](https://hotcrm.com/docs/guides/import-and-export) on the documentation site covers the screens and files. Make them an **Admin** of the organization to give them the manual and Setup. The set itself is unchanged.
- **The go-live checklist says which steps need the platform administrator.** Creating an account directly, assigning **System Administrator** and impersonating a user are refused to an organization's owner and admins; inviting colleagues, staffing positions and assigning every other HotCRM set work for them.
- Sales, service, marketing, finance and project roles are refused it, as before.
