import { randomUUID } from "node:crypto";
import type { Env } from "@clipx/config";
import { DomainError } from "@clipx/contracts";

export interface PaymentOrderInput {
  amountMinor: bigint;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}

export interface PaymentOrderResult {
  providerOrderId: string;
  status: "CREATED" | "CAPTURED";
  checkoutUrl: string | null;
}

export interface PaymentAdapter {
  readonly name: string;
  readonly isLive: boolean;
  createOrder(input: PaymentOrderInput): Promise<PaymentOrderResult>;
}

export class SandboxPaymentAdapter implements PaymentAdapter {
  readonly name = "sandbox";
  readonly isLive = false;

  async createOrder(input: PaymentOrderInput): Promise<PaymentOrderResult> {
    if (input.amountMinor <= 0n) throw new DomainError("PAYMENT_AMOUNT_MISMATCH", "Amount must be positive");
    return {
      providerOrderId: `sandbox_${randomUUID()}`,
      status: "CAPTURED",
      checkoutUrl: null,
    };
  }
}

export class RazorpayPaymentAdapter implements PaymentAdapter {
  readonly name = "razorpay";
  readonly isLive: boolean;

  constructor(private readonly env: Env) {
    this.isLive = env.RAZORPAY_MODE === "live";
  }

  async createOrder(input: PaymentOrderInput): Promise<PaymentOrderResult> {
    if (this.isLive && (!this.env.ALLOW_LIVE_PAYMENTS || this.env.APP_ENV !== "production")) {
      throw new DomainError("LIVE_PAYMENTS_DISABLED", "Live payments are not enabled on this deployment");
    }
    if (!this.env.RAZORPAY_KEY_ID || !this.env.RAZORPAY_KEY_SECRET) {
      throw new DomainError("PROVIDER_UNAVAILABLE", "Razorpay keys are not configured");
    }

    const auth = Buffer.from(`${this.env.RAZORPAY_KEY_ID}:${this.env.RAZORPAY_KEY_SECRET}`).toString("base64");
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        authorization: `Basic ${auth}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        amount: Number(input.amountMinor),
        currency: input.currency,
        receipt: input.receipt,
        notes: input.notes,
      }),
    });

    if (!response.ok) {
      throw new DomainError("PROVIDER_UNAVAILABLE", `Razorpay order failed with ${response.status}`);
    }

    const data = (await response.json()) as { id?: string; status?: string };
    if (!data.id) throw new DomainError("PROVIDER_UNAVAILABLE", "Razorpay returned no order id");

    return {
      providerOrderId: data.id,
      status: "CREATED",
      checkoutUrl: null,
    };
  }
}

export function selectPaymentAdapter(env: Env): PaymentAdapter {
  if (env.RAZORPAY_MODE === "test" && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    return new RazorpayPaymentAdapter(env);
  }
  return new SandboxPaymentAdapter();
}
