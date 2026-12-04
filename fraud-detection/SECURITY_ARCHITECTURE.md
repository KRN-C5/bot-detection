# Security architecture

The executable only starts when ZESK_MODE=synthetic-development. Synthetic fixture tokens and tenant mappings remain public and are unsuitable for sensitive data. Local SQLite triggers block application-level updates and deletes of historical rows; local owners may alter the file or drop triggers. TLS, trusted authentication, production credential expiry, authorization and monitoring require future implementation. Preserve the loopback boundary and synthetic-only inputs until then.
