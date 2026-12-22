import { describe, expect, it } from 'vitest';
import { notificationUrl } from '../src/services/notification-url.js';

describe('notification deep links', () => {
  it('opens the chat (direct, group or family group) for messages, for kids and adults', () => {
    expect(notificationUrl({ type: 'message', roomId: 'r1' }, 'child')).toBe('/app/chats/r1');
    expect(notificationUrl({ type: 'message', roomId: 'r1' }, 'parent')).toBe('/app/chats/r1');
  });

  it('joins the call, or opens the chat without a call id', () => {
    expect(notificationUrl({ type: 'call', roomId: 'r1', callId: 'c1' }, 'parent')).toBe('/app/call/r1?callId=c1');
    expect(notificationUrl({ type: 'call', roomId: 'r1' }, 'child')).toBe('/app/chats/r1');
  });

  it('routes by role', () => {
    expect(notificationUrl({ type: 'alert', roomId: 'r1' }, 'parent')).toBe('/app/parent/watch/r1');
    expect(notificationUrl({ type: 'alert' }, 'admin')).toBe('/app/parent/alerts');
    expect(notificationUrl({ type: 'friend_approved' }, 'parent')).toBe('/app/parent/friends');
    expect(notificationUrl({ type: 'friend_approved' }, 'child')).toBe('/app/friends');
    expect(notificationUrl({ type: 'time_request' }, 'parent')).toBe('/app/parent/time');
    expect(notificationUrl({ type: 'time_granted' }, 'child')).toBe('/app/time');
    expect(notificationUrl({ type: 'study_challenge', packId: 'p1' }, 'child')).toBe('/app/learn/p1');
  });

  it('keeps an explicit url and ignores unsafe ids', () => {
    expect(notificationUrl({ type: 'filter_shared', url: '/app/filters' }, 'child')).toBe('/app/filters');
    expect(notificationUrl({ type: 'message', roomId: '../admin' }, 'child')).toBe('/app/chats');
    expect(notificationUrl({ type: 'unknown' }, 'parent')).toBe('/app/parent');
  });
});
