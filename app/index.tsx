// app/index.tsx
import { useRouter } from 'expo-router';
import React from 'react';
import { Button, Text, View } from 'react-native';

export default function HomeScreen() {
  const router = useRouter();

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Text style={{ fontSize: 24, marginBottom: 20 }}>pen and pencil identifier</Text>
      <Button title="Go to Camera" onPress={() => router.push('/camera')} />
    </View>
  );
}
