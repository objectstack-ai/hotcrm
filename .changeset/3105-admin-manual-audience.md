---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

The Admin Manual opens for an organization's administrators without a HotCRM permission set (#3105).

- **Who gains it.** FROM: only holders of HotCRM's **System Administrator** set read the Admin Manual, so the owner of an organization that installed HotCRM from the marketplace, and the account that set up a self-hosted server, met a refusal page. TO: everyone who may open **Setup** reads it: the organization's owner and admins, and the platform administrator.
- **Who loses it.** Someone who holds **System Administrator** and is a plain member of the organization no longer reads it, and does not see it under **Help**. They could not open Setup, where the go-live steps are taken, but they could follow the manual's **Importing Data** page, and still can import: the [import guide](https://hotcrm.com/docs/guides/import-and-export) on the documentation site covers the screens and files. Make them an **Admin** of the organization to give them the manual and Setup. The set itself is unchanged.
- **The manual says what the platform administrator does.** The go-live checklist names what an organization's owner and admins cannot do themselves: clear or reload the demo records, create an account directly, read a set in Studio, assign **System Administrator**, accept the offer that gives **CRM User** to everyone, and impersonate a user. The Access page says the same of **Queue Members** and of turning a module off. Each names who does it, or what an owner or admin does instead.
- Sales, service, marketing, finance and project roles are refused it, as before.
