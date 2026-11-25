import React, { useMemo, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { MobileApiClient } from "./src/lib/api-client";
import {
  InMemoryKeyValueStorage,
  OfflineVisitUploadQueue,
} from "./src/lib/offline-upload-queue";
import { CaptureVisitScreen } from "./src/screens/CaptureVisitScreen";
import { CollectionsScreen } from "./src/screens/CollectionsScreen";
import { DiaryScreen } from "./src/screens/DiaryScreen";
import { DiscoverScreen } from "./src/screens/DiscoverScreen";
import { SocialFeedScreen } from "./src/screens/SocialFeedScreen";

type TabId = "discover" | "feed" | "capture" | "diary" | "collections";

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("discover");
  const [pendingCount, setPendingCount] = useState(0);

  const api = useMemo(
    () =>
      new MobileApiClient({
        baseUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000",
        getToken: () => process.env.EXPO_PUBLIC_DEMO_TOKEN ?? null,
      }),
    [],
  );

  const uploadQueue = useMemo(
    () => new OfflineVisitUploadQueue(new InMemoryKeyValueStorage(), api),
    [api],
  );

  const refreshPending = async () => {
    const drafts = await uploadQueue.listDrafts();
    setPendingCount(drafts.filter((d) => d.status !== "SYNCED").length);
  };

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.content}>
        {activeTab === "discover" && <DiscoverScreen api={api} />}
        {activeTab === "feed" && <SocialFeedScreen api={api} />}
        {activeTab === "capture" && (
          <CaptureVisitScreen
            uploadQueue={uploadQueue}
            onQueued={() => void refreshPending()}
          />
        )}
        {activeTab === "diary" && <DiaryScreen api={api} uploadQueue={uploadQueue} />}
        {activeTab === "collections" && <CollectionsScreen api={api} />}
      </View>

      <View style={styles.tabBar}>
        {(
          [
            ["discover", "Discover"],
            ["feed", "Feed"],
            ["capture", "+ Ticket"],
            ["diary", pendingCount > 0 ? `Diary (${pendingCount})` : "Diary"],
            ["collections", "Lists"],
          ] as Array<[TabId, string]>
        ).map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setActiveTab(id)}
            style={[styles.tabButton, activeTab === id && styles.tabButtonActive]}
          >
            <Text style={[styles.tabLabel, activeTab === id && styles.tabLabelActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#090b10" },
  content: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    borderTopColor: "#1e293b",
    borderTopWidth: 1,
    backgroundColor: "#0d1018",
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 8,
  },
  tabButtonActive: { backgroundColor: "#f59e0b22" },
  tabLabel: { color: "#94a3b8", fontSize: 12, fontWeight: "600" },
  tabLabelActive: { color: "#fbbf24" },
});
