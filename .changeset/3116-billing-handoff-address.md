---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

The billing hand-off is off until a platform administrator enters an address, and the address and signing secret are entered in App Studio with no rebuild (#3116).

- **An installation with no address sends nothing.** FROM: a build with no address set sent each won deal and each activated contract to an example address, where every delivery failed, was retried for about 31 hours and stayed in the delivery log as failed. TO: HotCRM ships with no address, and an event without one queues nothing. A delivery already queued for the example address before the upgrade finishes its retries and is removed with the rest of the log.
- **A platform administrator can set it on an installed package.** FROM: the address and the signing secret could only be set while building HotCRM. TO: each of the two flows, **Billing Hand-off: Closed Won** and **Billing Hand-off: Contract Activated**, takes its address from the variable `billingEndpoint` and its secret from **Signing Secret** on its sending step, both edited under **Customize** in App Studio. Emptying the address switches the event off again. The secret is stored encrypted and is not shown again.
- **Only a platform administrator can do it**, who holds the platform's *Manage Metadata* right. HotCRM's own System Administrator does not hold it: the save is refused, and that person cannot open Setup or App Studio.
- **Check it after setting it.** Win a test deal and open the HTTP Deliveries list at `/_console/apps/com.objectstack.setup/sys_http_delivery`. A mistyped address is not refused and the run still says Completed. Use `https`: plain `http` is accepted and sends the data unencrypted. Without a secret the event is sent unsigned. The address is visible to every signed-in user, so do not use an address that is itself a key.
- **What happens while it is off is never sent later**, including deals won between **Restore package original** and entering the values again.
- **`HOTCRM_BILLING_ENDPOINT` and `HOTCRM_BILLING_SIGNING_SECRET` at build time work as before.** A deployment that sets them needs to do nothing. What is saved in App Studio replaces them for that flow, and App Studio is the recommended place for the signing secret: it can be changed without a rebuild. On such a build, **Restore package original** goes back to the built address and does not switch the event off.
- **A customized flow keeps sending the old content after an upgrade.** Nothing warns you; the only sign is the version shown when you click **Overrides HotCRM**. Restore the package original and enter the values again to take the new version. This also holds for a customization saved before this version.

What is sent, when, and the request headers are unchanged.
