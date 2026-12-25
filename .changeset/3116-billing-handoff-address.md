---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

The billing hand-off is off until an administrator enters an address, and the address and signing secret are entered in App Studio with no rebuild (#3116).

- **An installation with no address sends nothing.** FROM: a build with no address set sent each won deal and each activated contract to an example address, where every delivery failed, was retried for about 31 hours and stayed in the delivery log as failed. TO: HotCRM ships with no address, and an event without one queues nothing. A delivery already queued for the example address before the upgrade finishes its retries and is removed with the rest of the log.
- **An administrator can set it on an installed package.** FROM: the address and the signing secret could only be set while building HotCRM. TO: each of the two flows, **Billing Hand-off: Closed Won** and **Billing Hand-off: Contract Activated**, takes its address from the variable `billingEndpoint` and its secret from **Signing Secret** on its sending step, both edited under **Customize** in App Studio. Emptying the address switches the event off again. The secret is stored encrypted and is not shown again.
- **`HOTCRM_BILLING_ENDPOINT` and `HOTCRM_BILLING_SIGNING_SECRET` at build time work as before.** A deployment that sets them needs to do nothing. What an administrator saves in App Studio replaces them for that flow.
- **If you had already customized either flow in App Studio.** A customization saved before this version keeps the address and secret it has. It takes later versions of the flow only after you restore the package original and enter them again.

What is sent, when, and the request headers are unchanged.
