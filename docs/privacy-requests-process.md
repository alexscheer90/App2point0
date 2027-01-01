# Privacy request and rights-holder complaint process

Status: Mobile #MACtion 2.2.0, December 31, 2026.

## Privacy requests

1. The reader uses Settings -> Privacy & Data controls first:
   - Clear cached athletic content.
   - Reset personalization preferences.
   - Manage followed Live Activities.
   - Request deletion of eligible server-held data.
2. If the reader cannot complete the request in the app, they email the
   support address with "Mobile MACtion privacy request" in the subject.
3. The reviewer asks for only the information needed to handle the request.
   The reader must not send passwords, notification tokens, private keys or
   other sensitive information.
4. The reviewer records the request date, type, result and completion date.
5. Eligible server data is deleted through the installation-scoped deletion
   process. A successful deletion ends matching Live Activities first, removes
   push, Live Activity, beta usage rows bound to the installation key and
   security reports, and writes a 120-day one-way deletion marker. Crash
   reports and feedback cannot be matched to an installation and expire under
   their retention limits.
6. The reviewer replies with the outcome and any limitation.

## Rights-holder complaints

1. The rights holder emails the support address with "Mobile MACtion content
   rights request" in the subject.
2. The email must identify the item, where it appears, the rights holder and
   the requested action.
3. The reviewer acknowledges receipt, removes or replaces the item while
   reviewing it where appropriate, and records the decision.
4. The reviewer updates `docs/ip-content-rights-register.md` if a source or
   permission changes.

## Internal review

- Review privacy requests and rights-holder complaints at least monthly.
- Keep records minimal and do not create an unnecessary identity system.
- Do not promise a response time or service availability level.
