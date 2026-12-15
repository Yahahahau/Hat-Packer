import type { SpriteFrameData } from "./spriteframedata";
import { makeImage } from "./utils";

export class AnimationController {
    context: CanvasRenderingContext2D;
    curFrames: SpriteFrameData[];
    curImgs: HTMLImageElement[];
    curFrameIndex: number;
    start: number; prev: number;
    ticks: number;
    animId: number;
    fps: number;
    animationScale: number;
    isPlaying: boolean;
    onFrame: ((index: number) => void) | null = null;
    // view placement (canvas pixels). Only the Preview moves it; everything else keeps the old 0,0 origin.
    originX = 0;
    originY = 0;
    // smooth (bilinear) or hard-edged (pixel art) scaling. Display only.
    smoothing = true;
    // the frame that is on the canvas right now (redraw after a resize without waiting for the next tick)
    shownIndex = -1;

    constructor(ctx2d: CanvasRenderingContext2D)
    {
        this.context = ctx2d;

        this.curFrames = [];
        this.curImgs = [];
        this.curFrameIndex = 0;
        this.start = null;
        this.prev = null;
        this.ticks = 0;
        this.animId = null;
        this.fps = 18;
        this.animationScale = 1;

        this.isPlaying = false;
    }

    resetAnimation()
    {
        this.curFrames = [];
        this.curImgs = [];
        this.curFrameIndex = 0;
        this.shownIndex = -1;
        this.start = null;
        this.prev = null;
        this.ticks = 0;
    }

    tick(timestamp: number)
    {
        this.start = timestamp;
        if(this.prev === null)
        {
            this.prev = timestamp;
        }
        const elapsed = this.start - this.prev;
        this.ticks += elapsed;

        if(this.ticks > 1000/this.fps)
        {
            const curFrame = this.curFrames[this.curFrameIndex];
            const img = this.curImgs[this.curFrameIndex];
            if(this.onFrame) this.onFrame(this.curFrameIndex);

            this.shownIndex = this.curFrameIndex;
            this.curFrameIndex = (this.curFrameIndex + 1) % this.curFrames.length;

            this.clearCanvas();

            this.drawImage(img, curFrame);
            this.ticks = 0;
        }
        this.animId = requestAnimationFrame((ts)=>{ this.tick(ts); });
        this.prev = this.start;
    }

    drawImage(frameImg: HTMLImageElement, rectInfo: SpriteFrameData, withBoundingBox = false, withClipping = false)
    {
        const r = rectInfo.rect;
        const frame = rectInfo.frameRect;
        const transform = rectInfo.transform;

        const flipFactorX = (transform.flipX) ? -1 : 1;
        const flipFactorY = (transform.flipY) ? -1 : 1;

        const totalScaleToDrawX = flipFactorX * this.animationScale;
        const totalScaleToDrawY = flipFactorY * this.animationScale;

        this.context.save();
        this.context.imageSmoothingEnabled = this.smoothing;
        if(this.smoothing) this.context.imageSmoothingQuality = 'high';

        if(this.originX || this.originY) this.context.translate(this.originX, this.originY);
        this.context.scale(totalScaleToDrawX, totalScaleToDrawY);
        if(transform.flipX)
        {
            this.context.translate(-transform.newWidth, 0);
        }

        if(transform.flipY)
        {
            this.context.translate(0, -transform.newHeight);
        }

        this.context.drawImage(
            frameImg,
            r.x, r.y, r.width, r.height, 
            -frame.frameX * flipFactorX,
            -frame.frameY * flipFactorY,
            transform.newWidth,
            transform.newHeight
        );

        if(withBoundingBox)
        {
            // dashed: the real (trimmed) pixels, drawn with the very same transform / offsets as the image,
            // so it always follows the data that is packed and exported
            this.context.save();
            this.context.setLineDash([5 / this.animationScale, 4 / this.animationScale]);
            this.context.strokeStyle = '#4f8cff';
            this.context.lineWidth = 1 / this.animationScale;
            this.context.strokeRect(-frame.frameX * flipFactorX, -frame.frameY * flipFactorY, transform.newWidth, transform.newHeight);
            this.context.restore();
        }

        this.context.restore();

        if(withClipping)
        {
            // scuffed clipping logic
            this.context.clearRect(
                frame.frameWidth * this.animationScale, 
                0, 
                this.context.canvas.width, 
                this.context.canvas.height
            );
            this.context.clearRect(
                0, 
                frame.frameHeight * this.animationScale, 
                this.context.canvas.width, 
                this.context.canvas.height
            );
        }

        if(withBoundingBox)
        {
            this.context.save();
            this.context.strokeStyle = '#9ba5b8';
            this.context.beginPath();
            // solid: the frame canvas (original size, what the engine positions)
            this.context.rect(0, 0, frame.frameWidth * this.animationScale, frame.frameHeight * this.animationScale);
            this.context.stroke();
            this.context.restore();
        }

    }

    // Build the images for `frames` into a local list (never into this.curImgs while loading), so two loads
    // that overlap (fast prefix switching, live reload) can never mix frames and images of different prefixes.
    async _prepFrameImages(frames: SpriteFrameData[]): Promise<HTMLImageElement[]>
    {
        // avoid repeatedly making html Image elements from big spritesheet images. cache them here instead
        const imgCache: Map<string, HTMLImageElement> = new Map();
        const imgs: HTMLImageElement[] = [];
        for (const frame of frames)
        {
            let curimg = null;
            if(frame.type === 'spritesheet_frame')
            {
                if(!imgCache.has(frame.spritesheetId))
                {
                    const himg = await makeImage(frame);
                    imgCache.set(frame.spritesheetId, himg);
                    curimg = himg;
                }
                else
                {
                    curimg = imgCache.get(frame.spritesheetId);
                }
            }
            else
            {
                curimg = await makeImage(frame);
            }
            imgs.push(curimg);
        }
        return imgs;
    }

    private loadGen = 0;
    /** Loads frames + images together. Returns false when a newer load started meanwhile (nothing was changed). */
    async initFrames(frames: SpriteFrameData[]): Promise<boolean>
    {
        const gen = ++this.loadGen;
        const imgs = await this._prepFrameImages(frames);
        if(gen !== this.loadGen) return false;
        this.curFrames = frames;
        this.curImgs = imgs;
        this.curFrameIndex = 0;
        return true;
    }

    play()
    {
        this.animId = requestAnimationFrame((ts)=>{ this.tick(ts); });
        this.isPlaying = true;
    }

    // pause keeps the loaded frames (stopAnimation resets everything)
    pause()
    {
        if(this.animId !== null) cancelAnimationFrame(this.animId);
        this.animId = null;
        this.isPlaying = false;
        this.prev = null;
        this.ticks = 0;
    }

    // draw one frame (used by the frame strip and for the still preview)
    showFrame(index: number)
    {
        const n = this.curFrames.length;
        if(n === 0 || this.curImgs.length !== n) return;
        this.curFrameIndex = ((index % n) + n) % n;
        this.shownIndex = this.curFrameIndex;
        this.clearCanvas();
        this.drawImage(this.curImgs[this.curFrameIndex], this.curFrames[this.curFrameIndex]);
    }

    // draw the frame that is already on screen again (after the canvas was resized / the view moved),
    // in the same task, so there is never a blank frame in between. Does not advance playback.
    redrawShown()
    {
        const n = this.curFrames.length;
        if(n === 0 || this.curImgs.length !== n) return;
        const i = this.shownIndex >= 0 && this.shownIndex < n ? this.shownIndex : this.curFrameIndex;
        this.clearCanvas();
        this.drawImage(this.curImgs[i], this.curFrames[i]);
    }

    stopAnimation()
    {
        if(this.animId !== null)
        {
            cancelAnimationFrame(this.animId);
        }
        this.resetAnimation();
        this.animId = null;
        this.isPlaying = false;
    }

    clearCanvas()
    {
        const widthToClear = this.context.canvas.width;
        const heightToClear = this.context.canvas.height;
        this.context.clearRect(0, 0, widthToClear, heightToClear);
    }
}