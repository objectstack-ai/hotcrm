---
"hotcrm": patch
---

Invoicing: **Request Invoice** on a payment plan step stores the tax rate you type, and its dialog works in the Sales app (#3136).

- FROM: typing 13 in the dialog's **Tax Rate %** gave an invoice request line of 0.13%, so its tax was far too low. In the Sales app the field showed "cannot display this parameter" and the dialog could not be submitted; it worked only in Order to Cash.
- TO: the dialog's tax rate is a plain number. Typing 13 gives a 13% line with the right tax, 0 is accepted, and a rate below 0 or above 100 is refused with nothing written. The dialog can be filled in and submitted in both apps. After the request is created it still opens for editing in the Sales app.
- **Check your invoice requests.** Invoice requests already created with Request Invoice on a payment plan step may carry a tax rate a hundred times too small (0.13% where 13% was typed). Open each one that is still a draft, rejected or withdrawn and correct the rate on its lines before you submit it; for one already submitted or approved, check its tax with finance before an invoice is registered against it.
