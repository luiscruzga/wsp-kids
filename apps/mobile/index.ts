// Entry: the notification background task (lib/push) must be defined before the app starts, also when Android
// wakes the app only to run it ("headless"). Then expo-router takes over.
import './src/lib/push';
import 'expo-router/entry';
