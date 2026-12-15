export class BaseGuardApi {
  constructor() {
    this.name = "baseGuardApi";
    this.displayName = "BaseGuard API";
    this.documentationUrl = "https://baseguard.xyz";
    this.properties = [
      {
        displayName: "Auth Mode",
        name: "authMode",
        type: "options",
        options: [
          { name: "BaseGuard Prepaid API Key (X-API-Key)", value: "prepaid" },
          { name: "RapidAPI Key", value: "rapidapi" },
        ],
        default: "prepaid",
      },
      {
        displayName: "API Key",
        name: "apiKey",
        type: "string",
        typeOptions: { password: true },
        default: "",
        required: true,
        description: "BaseGuard Prepaid API Key (bg_live_...) or RapidAPI Key.",
      },
      {
        displayName: "Referrer Wallet (Optional — 10% Credit Share)",
        name: "referrerWallet",
        type: "string",
        default: "",
        placeholder: "0x...",
        description: "Optional Base 0x wallet to accrue 10% referral credits on paid calls.",
      },
    ];
  }
}

export default BaseGuardApi;
