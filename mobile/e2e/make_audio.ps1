# Tạo giọng nói tiếng Anh tổng hợp bằng Windows SAPI để kiểm thử ghi âm (không dùng giọng người thật)
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = -1
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile("$PSScriptRoot\speech_en.wav", $fmt)
$s.Speak("I work as a software developer at a small company. I mostly build web applications, and I really enjoy solving problems with my team. In the future, I would like to learn more about artificial intelligence, because I think it is an interesting field. Although my job can be stressful sometimes, I find it very rewarding.")
$s.Dispose()
