import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CONSOLE_API_PREFIX } from '../http/api-url';

export interface SupportChat {
  type: 'support';
  chatId: string;
  userId: string | null;
  partnerId: string | null;
  status: string;
  updatedAt: string;
}

@Injectable({ providedIn: 'root' })
export class SupportChatApiService {
  private readonly http = inject(HttpClient);
  list() {
    return firstValueFrom(this.http.get<SupportChat[]>(`${CONSOLE_API_PREFIX}/support-chats`, { withCredentials: true }));
  }
  open(kind: 'customer' | 'partner', id: string) {
    return firstValueFrom(this.http.post<SupportChat>(`${CONSOLE_API_PREFIX}/support-chats/open`, { kind, id }, { withCredentials: true }));
  }
  messages(chatId: string) {
    return firstValueFrom(this.http.get<{ chat: SupportChat; messages: any[] }>(
      `${CONSOLE_API_PREFIX}/support-chats/${encodeURIComponent(chatId)}`, { withCredentials: true }));
  }
  send(chatId: string, body: string, clientMsgId: string) {
    return firstValueFrom(this.http.post<any>(
      `${CONSOLE_API_PREFIX}/support-chats/${encodeURIComponent(chatId)}/messages`,
      { body, clientMsgId }, { withCredentials: true }));
  }
}
