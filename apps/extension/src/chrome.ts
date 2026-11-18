/** The deliberately small Chrome API surface used by Quick Capture. No remote SDK. */
export interface Tab { id?: number; url?: string; windowId?: number }
export interface Sender { id?: string; url?: string; tab?: Tab }
export interface RequestEvent {
  tabId: number; url: string; initiator?: string; method: string; timeStamp: number;
  requestId: string; type: string; statusCode?: number; error?: string;
}
type Listener<Args extends unknown[]> = { addListener(listener: (...args: Args) => void): void };
type MessageListener = (message: unknown, sender: Sender, respond: (response: unknown) => void) => boolean | void;
interface ChromeApi {
  runtime: {
    id: string;
    sendMessage(message: unknown): Promise<unknown>;
    onMessage: { addListener(listener: MessageListener): void };
    onMessageExternal: { addListener(listener: MessageListener): void };
  };
  action: { onClicked: Listener<[Tab]> };
  sidePanel: { open(options: { tabId: number }): Promise<void> };
  permissions: {
    request(permissions: { origins: string[] }): Promise<boolean>;
    contains(permissions: { origins: string[] }): Promise<boolean>;
    remove(permissions: { origins: string[] }): Promise<boolean>;
    onRemoved: Listener<[{ origins?: string[]; permissions?: string[] }]>;
  };
  tabs: {
    get(id: number): Promise<Tab>;
    create(options: { url: string; active?: boolean }): Promise<Tab>;
    update(id: number, options: { url: string }): Promise<Tab>;
    onUpdated: Listener<[number, { url?: string; status?: string }, Tab]>;
    onRemoved: Listener<[number]>;
    onActivated: Listener<[{ tabId: number }]>;
  };
  storage: {
    session: { get(key: string): Promise<Record<string, unknown>>; set(value: Record<string, unknown>): Promise<void>; remove(key: string): Promise<void> };
    onChanged: Listener<[Record<string, { oldValue?: unknown; newValue?: unknown }>, string]>;
  };
  webRequest: {
    onCompleted: { addListener(listener: (event: RequestEvent) => void, filter: { urls: string[] }): void; removeListener(listener: (event: RequestEvent) => void): void };
    onErrorOccurred: { addListener(listener: (event: RequestEvent) => void, filter: { urls: string[] }): void; removeListener(listener: (event: RequestEvent) => void): void };
  };
}
export const chrome = (globalThis as unknown as { chrome: ChromeApi }).chrome;
