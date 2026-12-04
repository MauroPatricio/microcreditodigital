const noopSubscription = { remove: () => {} };

export const AndroidImportance = {
  UNKNOWN: 0,
  UNSPECIFIED: 1,
  NONE: 2,
  MIN: 3,
  LOW: 4,
  DEFAULT: 5,
  HIGH: 6,
  MAX: 7,
};

export function setNotificationHandler() {}
export function addNotificationReceivedListener() {
  return noopSubscription;
}
export function addNotificationResponseReceivedListener() {
  return noopSubscription;
}
export function removeNotificationSubscription() {}
export async function getPermissionsAsync() {
  if (typeof window !== 'undefined' && 'Notification' in window) {
    return { status: window.Notification.permission === 'granted' ? 'granted' : 'undetermined', granted: window.Notification.permission === 'granted' };
  }
  return { status: 'undetermined', granted: false };
}
export async function requestPermissionsAsync() {
  return getPermissionsAsync();
}
export async function getExpoPushTokenAsync() {
  return { data: null, type: 'web' };
}
export async function getDevicePushTokenAsync() {
  return { data: null, type: 'web' };
}
export async function setNotificationChannelAsync() {
  return null;
}
export async function getPresentedNotificationsAsync() {
  return [];
}
export async function dismissAllNotificationsAsync() {}
export async function scheduleNotificationAsync() {
  return null;
}
export async function cancelAllScheduledNotificationsAsync() {}
export async function setBadgeCountAsync() {
  return false;
}

export default {
  AndroidImportance,
  setNotificationHandler,
  addNotificationReceivedListener,
  addNotificationResponseReceivedListener,
  removeNotificationSubscription,
  getPermissionsAsync,
  requestPermissionsAsync,
  getExpoPushTokenAsync,
  getDevicePushTokenAsync,
  setNotificationChannelAsync,
  getPresentedNotificationsAsync,
  dismissAllNotificationsAsync,
  scheduleNotificationAsync,
  cancelAllScheduledNotificationsAsync,
  setBadgeCountAsync,
};
