import React, { useState, useRef, useEffect } from 'react';
import { Upload, Camera, X, AlertCircle, Loader2 } from 'lucide-react';
import imageCompression from 'browser-image-compression';

const rearCamera = /\b(rear|back|environment|trasera|posterior)\b/i;
const frontCamera = /\b(front|frontal|selfie)\b/i;

const findRearCamera = async () => {
    const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
    return devices?.find(device =>
        device.kind === 'videoinput' && device.deviceId && rearCamera.test(device.label)
    );
};

const openStudentCamera = async () => {
    const openDevice = device => navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: device.deviceId } }
    });

    // En PC, Windows puede identificar la cámara por nombre y omitir facingMode.
    const rear = await findRearCamera();
    if (rear) return openDevice(rear);

    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { exact: 'environment' } }
        });
    } catch (error) {
        if (!['OverconstrainedError', 'NotFoundError'].includes(error.name)) throw error;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    }

    // Algunos navegadores solo revelan los nombres después de conceder permiso.
    const [track] = stream.getVideoTracks();
    const settings = track.getSettings();
    if (settings.facingMode === 'environment' || rearCamera.test(track.label)) return stream;
    const detected = await findRearCamera();
    if (detected && detected.deviceId !== settings.deviceId) {
        stream.getTracks().forEach(item => item.stop());
        return openDevice(detected);
    }
    if (settings.facingMode === 'user' || frontCamera.test(track.label)) {
        stream.getTracks().forEach(item => item.stop());
        throw new DOMException('No se encontró la cámara trasera.', 'NotFoundError');
    }
    return stream;
};

// El recorte centrado coincide con object-cover en la vista previa cuadrada.
const squarePhoto = (source, name) => {
    const width = source.videoWidth || source.naturalWidth;
    const height = source.videoHeight || source.naturalHeight;
    const side = Math.min(width, height);
    const size = Math.min(side, 800);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
    return imageCompression.canvasToFile(canvas, 'image/jpeg', name, Date.now(), 0.94);
};

const FileInput = ({ label, name, onChange, error }) => {
    const [preview, setPreview] = useState(null);
    const [localError, setLocalError] = useState('');
    const [compressing, setCompressing] = useState(false);

    // Estados para la webcam
    const [showWebcam, setShowWebcam] = useState(false);
    const videoRef = useRef(null);
    const [cameraReady, setCameraReady] = useState(false);
    const inputRef = useRef(null);

    useEffect(() => {
        if (!showWebcam) return;
        let cancelled = false;
        let stream;
        const video = videoRef.current;
        openStudentCamera().then(camera => {
            if (cancelled) {
                camera.getTracks().forEach(track => track.stop());
                return;
            }
            stream = camera;
            video.srcObject = stream;
            return video.play();
        }).catch(err => {
            if (cancelled) return;
            setShowWebcam(false);
            setLocalError(err.name === 'NotFoundError'
                ? 'No se encontró la cámara trasera. Puedes subir una foto.'
                : 'No se pudo abrir la cámara. Verifica los permisos y que esté disponible.');
        });
        return () => {
            cancelled = true;
            stream?.getTracks().forEach(track => track.stop());
            video.srcObject = null;
        };
    }, [showWebcam]);

    const compressImage = async (file) => {
        const TARGET_KB = 100 * 1024; // 100 KB target
        const options = {
            maxSizeMB: 0.09, // ~90 KB para dejar margen
            maxWidthOrHeight: 800,
            useWebWorker: true,
            fileType: 'image/jpeg',
        };
        try {
            let compressedFile = file.size > TARGET_KB ? await imageCompression(file, options) : file;

            // Segundo pase si aún supera el target
            if (compressedFile.size > TARGET_KB) {
                compressedFile = await imageCompression(compressedFile, {
                    maxSizeMB: 0.07, // ~70 KB segundo intento
                    maxWidthOrHeight: 600,
                    useWebWorker: true,
                    fileType: 'image/jpeg',
                });
            }

            // Renombrar a .jpg
            return new File([compressedFile], file.name.replace(/\.[^/.]+$/, '') + '.jpg', {
                type: 'image/jpeg',
                lastModified: Date.now(),
            });
        } catch (error) {
            console.error('Error al comprimir', error);
            throw new Error(error.message || 'Error al comprimir la imagen');
        }
    };

    const processPhoto = async (source, name) => {
        setCompressing(true);
        try {
            const image = typeof source === 'string' ? await imageCompression.loadImage(source) : source;
            const file = await compressImage(await squarePhoto(image, name));
            setPreview(await imageCompression.getDataUrlFromFile(file));
            onChange(file);
        } catch (err) {
            console.error(err);
            setLocalError('Error al procesar la imagen.');
        } finally {
            setCompressing(false);
        }
    };

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setLocalError('El archivo debe ser una imagen.');
            return;
        }
        setLocalError('');
        const url = URL.createObjectURL(file);
        try {
            await processPhoto(url, file.name);
        } finally {
            URL.revokeObjectURL(url);
        }
    };

    const triggerInput = () => {
        if (!inputRef.current) return;
        inputRef.current.value = '';
        inputRef.current.click();
    };

    const clearSelection = () => {
        setPreview(null);
        setLocalError('');
        onChange(null);
        if (inputRef.current) inputRef.current.value = '';
    };

    const startCamera = () => {
        setLocalError('');
        setCameraReady(false);
        setShowWebcam(true);
    };

    const captureSnapshot = () => {
        const video = videoRef.current;
        if (!video?.videoWidth || !video.videoHeight) return;
        processPhoto(video, `camara_${Date.now()}.jpg`);
        setShowWebcam(false);
    };

    return (
        <div className="flex flex-col gap-2">
            {label && <label className="text-sm font-medium text-text-secondary">{label}</label>}

            <div className={`
                relative flex flex-col items-center justify-center w-full
                border-2 border-dashed rounded-xl overflow-hidden
                transition-all duration-300
                ${(error || localError) ? 'border-error bg-error/5' : 'border-border bg-surface/50 hover:border-primary/50'}
                ${showWebcam || preview ? 'max-w-xs' : 'min-h-[12rem]'}
            `}>
                {compressing ? (
                    <div className="flex flex-col items-center gap-3">
                        <Loader2 className="w-8 h-8 text-primary animate-spin" />
                        <p className="text-xs font-bold text-primary animate-pulse uppercase tracking-widest">Procesando...</p>
                    </div>
                ) : showWebcam ? (
                    <div className="w-full">
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            onPlaying={() => setCameraReady(true)}
                            className="block w-full aspect-square object-cover bg-black"
                        />
                        <div className="flex flex-wrap items-center justify-center gap-2 p-2">
                            <button
                                type="button"
                                onClick={() => setShowWebcam(false)}
                                className="px-2 py-2 bg-error text-white font-bold rounded-full text-xs hover:bg-red-600 shadow-lg transition-transform active:scale-95"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={captureSnapshot}
                                disabled={!cameraReady}
                                className="px-2 py-2 bg-primary text-white font-bold rounded-full text-xs hover:scale-105 shadow-xl transition-all active:scale-95 disabled:opacity-50 flex items-center gap-1"
                            >
                                <Camera size={14} /> Tomar Foto
                            </button>
                        </div>
                    </div>
                ) : preview ? (
                    <div className="relative w-full aspect-square">
                        <img src={preview} alt="Vista previa de la foto del alumno" className="w-full h-full object-cover" />
                        <button
                            type="button"
                            aria-label="Quitar foto"
                            onClick={clearSelection}
                            className="absolute top-3 right-3 p-2 bg-black/60 rounded-full text-white hover:bg-error transition-all shadow-xl border border-white/10"
                        >
                            <X size={18} />
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-col items-center gap-4 p-2 w-full text-center">
                        <div className="grid grid-cols-2 gap-2 w-full max-w-[320px]">
                            <button
                                type="button"
                                onClick={triggerInput}
                                className="flex flex-col items-center justify-center gap-3 py-5 bg-surface border-2 border-border/50 rounded-2xl hover:border-primary group transition-all duration-300 active:scale-95 shadow-lg"
                            >
                                <Upload className="w-7 h-7 text-text-secondary group-hover:text-primary transition-transform group-hover:-translate-y-1" />
                                <span className="text-[11px] font-black uppercase tracking-wider text-text-secondary group-hover:text-primary">Subir</span>
                            </button>

                            <button
                                type="button"
                                onClick={startCamera}
                                className="flex flex-col items-center justify-center gap-3 py-5 bg-surface border-2 border-border/50 rounded-2xl hover:border-primary group transition-all duration-300 active:scale-95 shadow-lg"
                            >
                                <Camera className="w-7 h-7 text-text-secondary group-hover:text-primary transition-transform group-hover:-translate-y-1" />
                                <span className="text-[11px] font-black uppercase tracking-wider text-text-secondary group-hover:text-primary">Cámara</span>
                            </button>
                        </div>
                        <p className="text-xs text-text-secondary">Foto cuadrada · Recorte centrado</p>
                    </div>
                )}

                <input
                    ref={inputRef}
                    id={name}
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={handleFileChange}
                />
            </div>

            {(error || localError) && (
                <span className="text-xs text-error font-bold flex items-center gap-1.5 px-1">
                    <AlertCircle size={14} />
                    {localError || error}
                </span>
            )}
        </div>
    );
};

export default FileInput;
