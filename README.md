# BeatBot - Music Sequencer App

BeatBot is a modern, interactive music sequencer built with Next.js, React, and Web Audio API. Create and play your own beats with this intuitive visual interface featuring multiple tracks, real-time playback, and sample-based audio synthesis.

## 🎵 Features

- **Visual Sequencer Grid**: 10-track sequencer with 16-step timeline
- **Real-time Audio Playback**: Web Audio API for high-quality sound synthesis
- **Multiple Instruments**: Lead, Drums, Guitar, Bell, Wave, Arp, FX, Keys, Aux, and Bass tracks
- **Play/Pause Controls**: With BPM adjustment and elapsed time display
- **Interactive UI**: Responsive design with visual feedback
- **Undo/Redo Functionality**: History management for pattern editing
- **Playhead Visualization**: Orange indicator showing current playback position
- **Sample Support**: Load custom audio samples from `/public/samples`
- **Synth Fallbacks**: Built-in synthesized instruments when samples are unavailable

## 🚀 Getting Started

### Prerequisites

- Node.js (v18 or higher)
- npm, yarn, pnpm, or bun

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd beatbot
```

2. Install dependencies:
```bash
npm install
# or
yarn install
# or
pnpm install
# or
bun install
```

3. Run the development server:
```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser

## 🎛️ Usage

- **Toggle beats**: Click on the grid cells to activate/deactivate beats
- **Play/Pause**: Use the orange play/pause button
- **Adjust BPM**: Use the +/- buttons to change tempo
- **Clear pattern**: Click the eraser button to clear all beats
- **Undo/Redo**: Use the corresponding buttons to navigate history
- **Preview**: Hover over cells to see visual feedback

## 📁 Project Structure

```
beatbot/
├── app/                    # Next.js App Router pages
│   ├── layout.tsx          # Root layout with fonts
│   ├── page.tsx            # Main sequencer page
│   └── globals.css         # Global styles
├── components/             # React components
│   ├── sequencer-ui.tsx    # Main sequencer interface
│   └── ui/                 # Reusable UI components
├── lib/                    # Utility functions
├── public/                 # Static assets
│   ├── samples/            # Audio samples (optional)
│   └── ...                 # Other static files
```

## 🎧 Audio Implementation

The sequencer uses Web Audio API for precise timing and playback:
- Audio samples can be placed in `/public/samples/` directory
- Synthesized fallback instruments are provided for each track type
- Customizable BPM with accurate step timing
- Separate audio buffers for each track

## 🛠️ Scripts

- `npm run dev` - Start development server with TurboPack
- `npm run build` - Build for production
- `npm start` - Start production server
- `npm run lint` - Run ESLint

## 📸 Screenshots

![BeatBot Interface](public/sequencer-screenshot.png)

*The intuitive grid-based interface allows for quick beat creation and experimentation.*

### Interface Elements

- **Transport Controls**: Play/pause button, tempo adjustment, and elapsed time display
- **Visual Grid**: 10 tracks with 16-step timeline for beat creation
- **Instrument Icons**: Visual representation of different sound categories
- **Playhead Indicator**: Orange marker showing current playback position
- **Interactive Cells**: Click to toggle beats with visual feedback

## 🎨 Customization

To customize instruments:
1. Add your own samples to `/public/samples/`
2. Update the `SAMPLE_URLS` array in `sequencer-ui.tsx`
3. Modify instrument types in the `TRACKS` array

## 👷 Development

This project uses:
- Next.js 15.2.4
- React 19
- TypeScript
- Tailwind CSS
- Web Audio API
- Lucide React icons
- Shadcn UI components

## 🚀 Deployment

The app is ready for deployment on Vercel, Netlify, or any platform supporting Next.js applications. The build process creates an optimized static site that can be deployed with a single command.

### Vercel (Recommended)

```bash
vercel --prod
```

## 🤝 Contributing

Contributions are welcome! Here are some ideas for enhancement:
- Additional instrument types
- Pattern saving/loading functionality
- Export to audio formats (WAV, MP3)
- More sophisticated synthesis options
- MIDI input support
- Visualizer for audio output

## 📄 License

This project is open source and available under the MIT License.

## 🆘 Support

If you encounter issues or have questions:
1. Check the existing issues
2. Create a new issue with detailed information about your problem
3. Include browser version, OS, and steps to reproduce

## 🙏 Acknowledgements

- Built with Next.js and React
- Icons from Lucide React
- Audio synthesis inspired by Web Audio API best practices
- Design influenced by modern DAW interfaces

---

*Made with ❤️ using Next.js and Web Audio API*

For more information on Next.js features and API, check out the [Next.js Documentation](https://nextjs.org/docs).
