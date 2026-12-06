export interface MessagingPayload {
  toMobile10: string;
  message: string;
}

export interface MessagingResult {
  provider: 'wa.me' | 'whatsapp_cloud';
  url: string;
  delivered: boolean;
}

export interface MessagingProvider {
  buildLink(toMobile10: string, message: string): string;
  send(payload: MessagingPayload): Promise<MessagingResult>;
}

export class WaMeMessagingProvider implements MessagingProvider {
  buildLink(toMobile10: string, message: string): string {
    const clean = toMobile10.replace(/\D/g, '').slice(-10);
    return `https://wa.me/91${clean}?text=${encodeURIComponent(message)}`;
  }

  async send(payload: MessagingPayload): Promise<MessagingResult> {
    return {
      provider: 'wa.me',
      url: this.buildLink(payload.toMobile10, payload.message),
      delivered: false,
    };
  }
}

export const defaultMessagingProvider: MessagingProvider = new WaMeMessagingProvider();
