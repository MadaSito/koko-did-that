# Security implementation references

The Phase 1 password configuration follows the OWASP recommendation to prefer Argon2id and use at least 19 MiB memory, two iterations, and one lane. Parameters must be profiled on the actual host to avoid authentication-driven resource exhaustion. [1]

TOTP factors need encrypted seed storage, short validation windows, strict attempt limits, and atomic rejection of already-used time steps. Enrollment does not itself grant an authenticated session. Recovery methods must not bypass MFA assurance; recovery codes and factor replacement are not implemented in this milestone. [2]

These references inform the design; they do not establish a penetration-test result, complete OWASP conformity, or compliance certification.

## References

[1]: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html "OWASP Password Storage Cheat Sheet"
[2]: https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html "OWASP Multifactor Authentication Cheat Sheet"
