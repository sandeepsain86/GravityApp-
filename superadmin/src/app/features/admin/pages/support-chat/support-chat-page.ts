import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupportChatApiService, type SupportChat } from '../../../../core/services/support-chat-api.service';

@Component({
  selector: 'app-support-chat-page',
  imports: [CommonModule, FormsModule],
  templateUrl: './support-chat-page.html',
  styleUrl: './support-chat-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupportChatPage {
  private readonly api = inject(SupportChatApiService);
  readonly chats = signal<SupportChat[]>([]);
  readonly selected = signal<SupportChat | null>(null);
  readonly messages = signal<any[]>([]);
  readonly draft = signal('');
  readonly kind = signal<'customer' | 'partner'>('customer');
  readonly participantId = signal('');
  readonly error = signal('');

  constructor() {
    void this.load();
  }

  async load() {
    try {
      this.chats.set(await this.api.list());
      this.error.set('');
    } catch {
      this.error.set('Support chats could not be loaded.');
    }
  }

  async open(chat?: SupportChat) {
    try {
      const next = chat || await this.api.open(this.kind(), this.participantId().trim());
      this.selected.set(next);
      const data = await this.api.messages(next.chatId);
      this.messages.set(data.messages || []);
      this.error.set('');
    } catch {
      this.error.set('This support chat could not be opened.');
    }
  }

  async send() {
    const chat = this.selected();
    const body = this.draft().trim();
    if (!chat || !body) return;
    const clientMsgId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.draft.set('');
    try {
      const message = await this.api.send(chat.chatId, body, clientMsgId);
      this.messages.update((current) => [...current, message]);
      this.error.set('');
    } catch {
      this.error.set('Reply could not be sent.');
    }
  }
}
