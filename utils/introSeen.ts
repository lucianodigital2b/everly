import AsyncStorage from "@react-native-async-storage/async-storage";

// The cinematic intro plays once, on the first launch before sign-in.
const KEY = "everly.introSeen";

export async function hasSeenIntro(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === "1";
  } catch {
    return true;
  }
}

export async function markIntroSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, "1");
  } catch {
    // Worst case it plays again next launch.
  }
}
