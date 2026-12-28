import type { CDPSession, Page } from "@playwright/test";

/**
 * Stands in for the fingerprint reader or screen lock, with what Chromium has for testing. The
 * passkeys it makes and the signatures it gives are real ones, and only the finger is missing. So
 * this says nothing about how a real phone asks.
 */
export class TestPasskeys {
  private constructor(
    private readonly session: CDPSession,
    private readonly id: string,
  ) {}

  static async on(page: Page) {
    const session = await page.context().newCDPSession(page);
    await session.send("WebAuthn.enable");
    const { authenticatorId } = await session.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    return new TestPasskeys(session, authenticatorId);
  }

  /** The wrong finger, or no finger. */
  async refuse(refused = true) {
    await this.session.send("WebAuthn.setUserVerified", {
      authenticatorId: this.id,
      isUserVerified: !refused,
    });
  }

  /** Its owner deleted them all, or lost the device they were on. */
  async forget() {
    await this.session.send("WebAuthn.clearCredentials", { authenticatorId: this.id });
  }

  async all() {
    const { credentials } = await this.session.send("WebAuthn.getCredentials", {
      authenticatorId: this.id,
    });
    return credentials;
  }

  /** What an account in the cloud does with passkeys: the same ones, on another device. */
  async copyTo(other: TestPasskeys) {
    for (const { credentialId, privateKey, rpId, userHandle, signCount } of await this.all()) {
      await other.add({ credentialId, privateKey, rpId, userHandle, signCount });
    }
  }

  async add(credential: {
    credentialId: string;
    privateKey: string;
    rpId?: string | undefined;
    userHandle?: string | undefined;
    signCount: number;
  }) {
    const { rpId = "", userHandle = "", ...rest } = credential;
    await this.session.send("WebAuthn.addCredential", {
      authenticatorId: this.id,
      credential: { ...rest, rpId, userHandle, isResidentCredential: true },
    });
  }
}
