# A real mouse click through the X server. Unlike a simulated one, it also meets the areas that drag the window.
import ctypes as C,sys,time
X=C.CDLL('libX11.so.6');T=C.CDLL('libXtst.so.6');X.XOpenDisplay.restype=C.c_void_p
d=C.c_void_p(X.XOpenDisplay(None))
x,y=int(sys.argv[1]),int(sys.argv[2])
T.XTestFakeMotionEvent(d,-1,x-3,y,0);X.XFlush(d);time.sleep(.1)
T.XTestFakeMotionEvent(d,-1,x,y,0);X.XFlush(d);time.sleep(.15)
if len(sys.argv)<4:
  T.XTestFakeButtonEvent(d,1,1,0);X.XFlush(d);time.sleep(.08);T.XTestFakeButtonEvent(d,1,0,0)
X.XFlush(d);X.XSync(d,0);time.sleep(.2)
