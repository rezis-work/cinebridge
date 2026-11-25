import React, { useEffect, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import type { MobileApiClient, MobileCollectionItem } from "../lib/api-client";

export function CollectionsScreen({ api }: { api: MobileApiClient }) {
  const [collections, setCollections] = useState<MobileCollectionItem[]>([]);

  useEffect(() => {
    void api
      .getMyCollections()
      .then(setCollections)
      .catch(() => setCollections([]));
  }, [api]);

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Collections</Text>
      <Text style={styles.subheading}>Manual, Cinema Memories, Shared, Smart & Challenges</Text>
      <FlatList
        data={collections}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>{item.name}</Text>
            <Text style={styles.meta}>
              {item.type} • {item.visibility}
            </Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No collections loaded.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  heading: { fontSize: 22, fontWeight: "700", color: "#ffffff" },
  subheading: { fontSize: 13, color: "#94a3b8", marginBottom: 12, marginTop: 4 },
  card: {
    backgroundColor: "#111521",
    borderColor: "#1e293b",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  title: { fontSize: 16, fontWeight: "600", color: "#f8fafc" },
  meta: { fontSize: 12, color: "#94a3b8", marginTop: 4 },
  empty: { color: "#64748b", marginTop: 24, textAlign: "center" },
});
