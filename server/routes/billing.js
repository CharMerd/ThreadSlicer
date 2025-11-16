const express = require("express");
const Stripe = require("stripe");
const {
  getOrCreateUser,
  updateStripeInfo,
  getUserByStripeCustomer,
} = require("../db");

const billingRouter = express.Router();
const stripeSecret = process.env.STRIPE_SECRET_KEY;
const stripe = stripeSecret ? new Stripe(stripeSecret, { apiVersion: "2022-11-15" }) : null;

billingRouter.post("/create-checkout-session", async (req, res) => {
  try {
    if (!stripe) {
      return res.status(500).json({ ok: false, message: "Stripe not configured" });
    }
    const { deviceId } = req.body || {};
    if (!deviceId) {
      return res.status(400).json({ ok: false, message: "deviceId required" });
    }
    let user = getOrCreateUser(deviceId);
    if (!user.stripe_customer_id) {
      const customer = await stripe.customers.create({
        metadata: { deviceId },
      });
      user = updateStripeInfo(user.id, { stripe_customer_id: customer.id });
    }
    const price = process.env.STRIPE_PRICE_ID;
    if (!price) {
      return res.status(500).json({ ok: false, message: "Stripe price missing" });
    }
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: user.stripe_customer_id,
      line_items: [{ price, quantity: 1 }],
      success_url: process.env.STRIPE_SUCCESS_URL || "https://threadslicer.example/success",
      cancel_url: process.env.STRIPE_CANCEL_URL || "https://threadslicer.example/cancel",
      metadata: { deviceId },
    });
    res.json({ ok: true, url: session.url });
  } catch (err) {
    console.error("create-checkout-session error", err);
    res.status(500).json({ ok: false, message: "Unable to create checkout session" });
  }
});

async function handleStripeWebhook(req, res) {
  if (!stripe) {
    return res.status(500).send("Stripe not configured");
  }
  const sig = req.headers["stripe-signature"];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Webhook signature verification failed", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        await markCustomerPlan(session.customer, session.subscription, "pro");
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.created": {
        const subscription = event.data.object;
        const planState = subscription.status === "active" ? "pro" : "free";
        await markCustomerPlan(subscription.customer, subscription.id, planState);
        break;
      }
      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        await markCustomerPlan(subscription.customer, null, "free");
        break;
      }
      default:
        break;
    }
    res.json({ received: true });
  } catch (err) {
    console.error("Stripe webhook handling failed", err);
    res.status(500).send("Webhook handler error");
  }
}

async function markCustomerPlan(customerId, subscriptionId, plan) {
  if (!customerId) return;
  const user = getUserByStripeCustomer(customerId);
  if (!user) return;
  updateStripeInfo(user.id, {
    plan,
    stripe_subscription_id: subscriptionId || null,
  });
}

module.exports = { billingRouter, handleStripeWebhook };
