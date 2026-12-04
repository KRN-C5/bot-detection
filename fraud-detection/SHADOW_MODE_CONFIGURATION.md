# Phase 6B shadow-mode controls

The integration is inert by default. The service v2 path requires all of:

- `ZESK_MODE=secure-local`
- `ZESK_PHASE6B_SYNTHETIC=1`
- `ZESK_SHADOW_ENABLED=1`

The isolated Zesk client additionally requires `ZESK_MODE=synthetic-integration` and `ZESK_FRAUD_INTEGRATION_ENABLED=1`. Setting `ZESK_FRAUD_EMERGENCY_DISABLED=1` stops new client delivery immediately. Invalid or non-loopback service URLs fail closed. The Compose environment sets only synthetic values.

Shadow response is advisory status only. The API does not accept reward, payout, wallet, account-status or decision fields. No automatic enforcement exists. No main Zesk workflow imports or calls the client during Phase 6B; integration remains a separate synthetic fixture path pending Phase 6C approval.

Verify disabled behavior with `ZESK_PHASE6B_SYNTHETIC=0` (v2 returns 404) and disabled client flags in `fraud-service-client.test.mjs`. A future rollout requires separate feature-flag ownership, production-safe identity and approval; none is configured here.
