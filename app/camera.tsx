/* eslint-disable @typescript-eslint/no-require-imports */
import AntDesign from "@expo/vector-icons/AntDesign";
import FontAwesome6 from "@expo/vector-icons/FontAwesome6";
import { useNavigation } from "@react-navigation/native";
import { CameraType, CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

// TensorFlow imports
import * as tf from "@tensorflow/tfjs";
import { bundleResourceIO, decodeJpeg } from "@tensorflow/tfjs-react-native";

const MODEL_INPUT_SIZE = 224;
const CAMERA_QUALITY = 0.4;
const MIN_CONFIDENCE = 0.75;

const { width, height } = Dimensions.get("window");

export default function App() {
  const navigation = useNavigation();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);

  const [uri, setUri] = useState<string | null>(null);
  const [facing, setFacing] = useState<CameraType>("back");
  const [model, setModel] = useState<tf.LayersModel | null>(null);
  const [classLabels, setClassLabels] = useState<string[]>([]);
  const [loadingModel, setLoadingModel] = useState(true);
  const [prediction, setPrediction] = useState<string | null>(null);

  // ✅ Load TensorFlow model + set GPU backend
  useEffect(() => {
    (async () => {
      await tf.ready();

      try {
        await tf.setBackend("rn-webgl");
        console.log("✅ TensorFlow backend:", tf.getBackend());

        const modelJson = require("./assets/model/model.json");
        const modelWeights = require("./assets/model/weights.bin");
        const metadataJson: { labels: (string | number)[] } = require(
          "./assets/model/metadata.json"
        );

        const modelLoader = bundleResourceIO(modelJson, modelWeights);
        const loadedModel = await tf.loadLayersModel(modelLoader);

        // ✅ Warm up model (avoids first-call lag)
        await loadedModel.predict(tf.zeros([1, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE, 3]));
        console.log("🔥 Model warmed up");

        setModel(loadedModel);

        if (metadataJson && Array.isArray(metadataJson.labels)) {
          setClassLabels(metadataJson.labels.map((label) => String(label)));
        }

        console.log("✅ Model loaded successfully");
      } catch (err) {
        console.error("❌ Error loading model or metadata:", err);
        Alert.alert(
          "Model Load Error",
          "Could not load the TensorFlow model. See console for details."
        );
      } finally {
        setLoadingModel(false);
      }
    })();
  }, []);

  if (!permission) return null;

  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <Text style={styles.permissionText}>
          We need your permission to use the camera
        </Text>
        <Pressable onPress={requestPermission} style={styles.permissionButton}>
          <Text style={styles.retryButtonText}>Grant Permission</Text>
        </Pressable>
      </View>
    );
  }

  const imageToTensor = async (uri: string) => {
    const response = await fetch(uri);
    const imageData = await response.arrayBuffer();
    const uInt8Array = new Uint8Array(imageData);
    return decodeJpeg(uInt8Array);
  };

  const analyzeImage = async (uri: string) => {
    if (!model || loadingModel) return;

    try {
      setPrediction(null);

      // ✅ Resize image before converting to tensor (faster decoding)
      const optimized = await ImageManipulator.manipulateAsync(uri, [
        { resize: { width: 300 } },
      ]);

      const tensor = await imageToTensor(optimized.uri);
      const resized = tf.image.resizeBilinear(tensor, [MODEL_INPUT_SIZE, MODEL_INPUT_SIZE]);
      const batched = resized.expandDims(0).toFloat().div(255);

      const predictionTensor = model.predict(batched) as tf.Tensor;
      const scores = await predictionTensor.data();
      const scoresArray = Array.from(scores);

      const pencilScore = scoresArray[0] || 0;
      const penScore = scoresArray[1] || 0;
      const maxRelevantScore = Math.max(pencilScore, penScore);
      const maxIndex = pencilScore > penScore ? 0 : 1;
      const confidence = maxRelevantScore * 100;

      let resultText: string;
      if (maxRelevantScore >= MIN_CONFIDENCE) {
        const label = classLabels[maxIndex] || `Class ${maxIndex}`;
        resultText = `${label} - Confidence: ${confidence.toFixed(2)}%`;
      } else {
        resultText = `❌ Undefined (Score too low)`;
      }

      setPrediction(resultText);

      predictionTensor.dispose();
      tf.dispose([tensor, resized, batched]);
    } catch (error) {
      console.error("❌ Error analyzing image:", error);
      setPrediction("Error analyzing image. See console.");
    }
  };

  const takePicture = async () => {
    if (loadingModel) return;
    const photo = await cameraRef.current?.takePictureAsync({ quality: CAMERA_QUALITY });
    if (photo?.uri) {
      setUri(photo.uri);
      setTimeout(() => analyzeImage(photo.uri), 200); // ✅ async delay for smoother UI
    }
  };

  const pickImage = async () => {
    if (loadingModel) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.5,
    });
    if (!result.canceled && result.assets.length > 0) {
      setUri(result.assets[0].uri);
      setTimeout(() => analyzeImage(result.assets[0].uri), 200);
    }
  };

  const toggleFacing = () => {
    setFacing((prev) => (prev === "back" ? "front" : "back"));
  };

  const PictureView = ({ uri }: { uri: string }) => (
    <View style={styles.resultContainer}>
      <Image source={{ uri }} contentFit="cover" style={styles.fullScreenImage} />

      {/* ✅ Back to index.tsx */}
      <Pressable onPress={() => navigation.goBack()} style={styles.exitButton}>
        <AntDesign name="close" size={30} color="white" />
      </Pressable>

      <View style={styles.analysisPanel}>
        {prediction ? (
          <>
            <Text style={styles.predictionTitle}>Analysis Result</Text>
            <Text style={styles.predictionText}>{prediction}</Text>
          </>
        ) : (
          <View style={{ alignItems: "center" }}>
            <ActivityIndicator size="large" color="#4CAF50" />
            <Text style={styles.analyzingText}>Analyzing image...</Text>
          </View>
        )}

        <Pressable
          onPress={() => {
            setUri(null);
            setPrediction(null);
          }}
          style={styles.retryButton}
        >
          <Text style={styles.retryButtonText}>Take Another Picture</Text>
        </Pressable>
      </View>
    </View>
  );

  const CameraViewComponent = () => (
    <View style={styles.cameraContainer}>
      <Pressable onPress={() => navigation.goBack()} style={styles.exitButton}>
        <AntDesign name="close" size={30} color="white" />
      </Pressable>

      {loadingModel ? (
        <ActivityIndicator
          size="large"
          color="white"
          style={{ position: "absolute", top: 50, alignSelf: "center", zIndex: 10 }}
        />
      ) : (
        <Text style={styles.modelReadyText}>
          Model Ready ({classLabels?.length ?? 0} classes)
        </Text>
      )}

      <View style={{ width, height }}>
        <CameraView
          ref={cameraRef}
          style={{ flex: 1 }}
          mode="picture"
          facing={facing}
          mute={false}
          responsiveOrientationWhenOrientationLocked
        />
      </View>

      <View style={styles.shutterContainer}>
        <Pressable onPress={pickImage} disabled={loadingModel}>
          <AntDesign name="picture" size={32} color={loadingModel ? "gray" : "white"} />
        </Pressable>

        <Pressable
          onPress={takePicture}
          disabled={loadingModel}
          style={({ pressed }) => [
            styles.shutterBtn,
            { opacity: pressed || loadingModel ? 0.5 : 1 },
          ]}
        >
          <View
            style={[
              styles.shutterBtnInner,
              { backgroundColor: loadingModel ? "gray" : "white" },
            ]}
          />
        </Pressable>

        <Pressable onPress={toggleFacing} disabled={loadingModel}>
          <FontAwesome6
            name="rotate-left"
            size={32}
            color={loadingModel ? "gray" : "white"}
          />
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {uri ? <PictureView uri={uri} /> : <CameraViewComponent />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  cameraContainer: { flex: 1, width: "100%", position: "relative" },
  modelReadyText: {
    position: "absolute",
    top: 50,
    alignSelf: "center",
    color: "#8BC34A",
    zIndex: 10,
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    fontWeight: "bold",
  },
  exitButton: {
    position: "absolute",
    top: 50,
    right: 20,
    zIndex: 20,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 25,
    padding: 6,
  },
  shutterContainer: {
    position: "absolute",
    bottom: 44,
    left: 0,
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 30,
    alignItems: "center",
    zIndex: 100,
  },
  shutterBtn: {
    backgroundColor: "transparent",
    borderWidth: 5,
    borderColor: "white",
    width: 85,
    height: 85,
    borderRadius: 45,
    alignItems: "center",
    justifyContent: "center",
  },
  shutterBtnInner: { width: 70, height: 70, borderRadius: 50 },
  resultContainer: { flex: 1, width: "100%", backgroundColor: "#000" },
  fullScreenImage: { width, height, position: "absolute" },
  analysisPanel: {
    position: "absolute",
    bottom: 0,
    width: "100%",
    minHeight: 180,
    backgroundColor: "rgba(15, 15, 15, 0.9)",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 25,
    alignItems: "center",
    justifyContent: "space-around",
  },
  predictionTitle: { fontSize: 16, fontWeight: "300", color: "#B0BEC5", marginBottom: 5 },
  predictionText: { fontSize: 22, fontWeight: "bold", color: "#4CAF50", textAlign: "center" },
  analyzingText: { color: "#B0BEC5", marginTop: 5 },
  retryButton: {
    backgroundColor: "#2196F3",
    paddingHorizontal: 30,
    paddingVertical: 12,
    borderRadius: 25,
    marginTop: 20,
  },
  retryButtonText: { color: "white", fontWeight: "bold", fontSize: 16 },
  permissionButton: {
    backgroundColor: "#2196F3",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 5,
    marginTop: 10,
  },
  permissionText: { textAlign: "center", color: "white", marginBottom: 10 },
});
 