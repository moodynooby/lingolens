import { defineExtensionMessaging } from '@webext-core/messaging';
import type { MessageProtocol } from './contracts';

export const messenger = defineExtensionMessaging<MessageProtocol>();
