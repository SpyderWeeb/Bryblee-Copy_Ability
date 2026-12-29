"""The installer's window. It finds the game and the profile by itself where it can; a Browse button for each where it
can't. The work itself is install.py's, done on a thread of its own; what it says comes back through a queue."""
import os,queue,sys,tempfile,threading,time,traceback
import tkinter as tk
from tkinter import ttk,filedialog,messagebox
import install as I
from gamefiles import BuildError
GREEN,RED,GREY,INK='#1c7a3e','#b3261e','#5f6368','#1f1f24'
LOG=os.path.join(tempfile.gettempdir(),'bryblee-install.log')
class Stopped(BuildError): pass
def short(p,n=54): return p if len(p)<=n else p[:18]+' ... '+p[-(n-23):]

class Row:
    """One folder to choose: a list of those found, a Browse button, and a line that says whether it will do."""
    def __init__(self,win,at,number,title,hint,kind):
        self.win,self.kind,self.items,self.good,self.turn=win,kind,[],None,0; f=ttk.Frame(win.body); f.grid(row=at,column=0,sticky='ew',pady=(0,16)); f.columnconfigure(0,weight=1)
        ttk.Label(f,text=f'{number}.  {title}',style='Head.TLabel').grid(row=0,column=0,columnspan=2,sticky='w')
        ttk.Label(f,text=hint,style='Hint.TLabel').grid(row=1,column=0,columnspan=2,sticky='w',pady=(1,5))
        self.box=ttk.Combobox(f,state='readonly',height=8); self.box.grid(row=2,column=0,sticky='ew'); self.box.bind('<<ComboboxSelected>>',lambda e:(self.box.selection_clear(),self.look()))
        self.button=ttk.Button(f,text='Browse...',command=self.browse); self.button.grid(row=2,column=1,padx=(8,0))
        self.line=ttk.Label(f,text='',style='Hint.TLabel',wraplength=560,justify='left'); self.line.grid(row=3,column=0,columnspan=2,sticky='w',pady=(5,0))
    def value(self): i=self.box.current(); return self.items[i] if 0<=i<len(self.items) else None
    def label(self,d):
        if self.kind=='game': n,where=I.game_name(d); return f'{n}   -   {short(where)}'
        n=I.name_of(d); n=n[:n.index('  (')] if '  (' in n else os.path.basename(d); return f'{n}   -   {short(d)}'
    def add(self,l,choose=False):
        l=[os.path.normpath(d) for d in l]; have={os.path.normcase(x) for x in self.items}
        for d in l:
            if os.path.normcase(d) not in have: self.items.append(d); have.add(os.path.normcase(d))
        self.box['values']=[self.label(d) for d in self.items]
        if l and (choose or self.box.current()<0): self.box.current([os.path.normcase(x) for x in self.items].index(os.path.normcase(l[0]))); self.look()
    def say(self,text,colour=GREY): self.line.configure(text=text,foreground=colour)
    def look(self):
        """Checks the chosen folder, off the window's thread. Only the last one asked for counts."""
        d=self.value(); self.good=None; self.turn+=1; t=self.turn
        if d: self.say('Checking ...')
        self.win.refresh()
        if not d: return
        def work():
            try: a=('ok',self.examine(d))
            except BuildError as x: a=('bad',str(x))
            except OSError as x: a=('bad',f'This folder could not be read: {x}')
            except Exception as x: note(); a=('bad',f'This folder could not be checked ({x!r}).')
            self.win.post(lambda:self.seen(t,d,a))
        threading.Thread(target=work,daemon=True).start()
    def examine(self,d):
        if self.kind=='game': I.try_game(d); self.needs=I.L.needs(d); return 'Found. This is the right version of the game (1.1.1).'
        k=I.state(d); self.found=k
        return {None:'Ready. Bryblee is not in this profile yet.','ours':'Bryblee is installed here. Install puts it in anew; Check files looks it over.','other':'Ready. A Bryblee that was put here by hand is in this profile: you will be asked about it.'}[k]
    def seen(self,t,d,a):
        if t!=self.turn: return
        self.good=d if a[0]=='ok' else None; self.say(a[1],RED if a[0]!='ok' else GREEN); self.win.refresh()
    def browse(self):
        ask='Choose your Longshot game folder (or any folder it is in)' if self.kind=='game' else 'Choose your Longshot profile folder (or any folder it is in)'
        first=self.value(); d=filedialog.askdirectory(parent=self.win.root,title=ask,mustexist=True,**({'initialdir':os.path.dirname(first)} if first else {}))
        if not d: return
        d=os.path.normpath(d); self.say('Looking in that folder ...'); self.win.root.configure(cursor='watch')
        def work():
            try: l=I.near(d,self.kind)
            except Exception: note(); l=[]
            self.win.post(lambda:self.chosen(d,l))
        threading.Thread(target=work,daemon=True).start()
    def chosen(self,d,l):
        self.win.root.configure(cursor='')
        if self.kind=='profile' and not l:
            try: empty=not os.listdir(d)
            except OSError: empty=False
            if empty and messagebox.askyesno('Make a new profile?',f'This folder is empty:\n\n{d}\n\nMake a new Longshot profile in it?',parent=self.win.root):
                try: I.new_profile(d); l=[d]
                except (OSError,BuildError) as x: messagebox.showerror('Bryblee',f'The profile could not be made: {x}',parent=self.win.root)
        if l:
            self.add(l,choose=True)
            if len(l)>1: messagebox.showinfo('More than one found',f'{len(l)} were found in that folder. The first one is chosen: open the list to choose another.',parent=self.win.root)
            return
        messagebox.showwarning('Not found here',f'There is no game that Longshot built in this folder:\n\n{d}\n\nChoose the folder that has longshot-game.exe in it, or any folder above it. If you have not played with Longshot yet, start the game from its launcher once, then come back.' if self.kind=='game' else
            f'There is no Longshot profile in this folder:\n\n{d}\n\nChoose the folder that has your "saves" and "mods" folders in it, or any folder above it. In the Longshot launcher, the Mods page has a button "Open mods folder": the profile is the folder just above that one.',parent=self.win.root)
        if self.value(): self.look()
        else: self.say('None chosen yet. Use Browse, or Search this PC.',RED)

def note():
    """An error nobody foresaw, written down whole."""
    try:
        with open(LOG,'a',encoding='utf-8') as f: f.write(time.strftime('%Y-%m-%d %H:%M:%S\n')+traceback.format_exc()+'\n')
    except OSError: pass

class Window:
    def __init__(self,root,search=True):
        self.root=root; self.q=queue.Queue(); self.busy=False; self.stop=False; self.searching=False; self.ver=I.B.load('expected.json')['version']; self.done=False
        root.title('Install Bryblee'); root.protocol('WM_DELETE_WINDOW',self.close); root.report_callback_exception=self.broke; root.configure(background='#ffffff')
        st=ttk.Style(root); base=('Segoe UI' if os.name=='nt' else 'DejaVu Sans'); 
        if os.name!='nt' and 'clam' in st.theme_names(): st.theme_use('clam')
        for n in ('TFrame','TLabel','TButton'): st.configure(n,font=(base,10))
        st.configure('TFrame',background='#ffffff'); st.configure('TLabel',background='#ffffff',foreground=INK); st.configure('Title.TLabel',font=(base,18,'bold')); st.configure('Head.TLabel',font=(base,11,'bold')); st.configure('Hint.TLabel',foreground=GREY,font=(base,9)); st.configure('Big.TButton',font=(base,11,'bold'),padding=(22,7))
        root.columnconfigure(0,weight=1); root.rowconfigure(0,weight=1); self.body=b=ttk.Frame(root,padding=(24,18,24,18)); b.grid(sticky='nsew'); b.columnconfigure(0,weight=1)
        top=ttk.Frame(b); top.grid(row=0,column=0,sticky='ew',pady=(0,18))
        try: self.art=tk.PhotoImage(master=root,file=os.path.join(I.HERE,'art','bryblee-64.png')); self.icon=tk.PhotoImage(master=root,file=os.path.join(I.HERE,'art','bryblee-256.png')); root.iconphoto(True,self.icon); ttk.Label(top,image=self.art).grid(row=0,column=0,rowspan=2,padx=(0,14))
        except tk.TclError: pass
        ttk.Label(top,text=f'Bryblee {self.ver}',style='Title.TLabel').grid(row=0,column=1,sticky='w'); ttk.Label(top,text='A mod for Longshot: wear the mask and become the enemies whose Souls you find.',style='Hint.TLabel').grid(row=1,column=1,sticky='w')
        self.game=Row(self,1,1,'Your game','The game Longshot built on this PC. The mod is made from it; it is only read, never changed.','game')
        self.profile=Row(self,2,2,'Your Longshot profile','Where your saves and mods are. Your saves are copied before anything else is done.','profile')
        f=ttk.Frame(b); f.grid(row=3,column=0,sticky='ew',pady=(0,16)); f.columnconfigure(0,weight=1)
        ttk.Label(f,text='3.  Longshot for Bryblee',style='Head.TLabel').grid(row=0,column=0,sticky='w'); ttk.Label(f,text='A second copy of Longshot that can play all of the creatures\' animations. You are asked first.',style='Hint.TLabel').grid(row=1,column=0,sticky='w',pady=(1,5))
        self.own_l=ttk.Label(f,text='',style='Hint.TLabel',wraplength=500,justify='left'); self.own_l.grid(row=2,column=0,sticky='w'); self.own_b=ttk.Button(f,text='Make it...',command=self.longshot); self.own_b.grid(row=0,column=1,rowspan=3,padx=(8,0)); self.needs=None
        s=ttk.Frame(b); s.grid(row=4,column=0,sticky='ew'); s.columnconfigure(1,weight=1)
        self.search_b=ttk.Button(s,text='Search this PC',command=self.search); self.search_b.grid(row=0,column=0); self.search_l=ttk.Label(s,text='Not in the lists above? This looks through your drives for them.',style='Hint.TLabel'); self.search_l.grid(row=0,column=1,sticky='w',padx=(10,0))
        ttk.Separator(b).grid(row=5,column=0,sticky='ew',pady=16)
        self.bar=ttk.Progressbar(b,mode='determinate'); self.bar.grid(row=6,column=0,sticky='ew')
        self.status=ttk.Label(b,text='',wraplength=600,justify='left'); self.status.grid(row=7,column=0,sticky='nw',pady=(8,12))
        b.rowconfigure(7,minsize=54); u=ttk.Frame(b); u.grid(row=8,column=0,sticky='ew'); u.columnconfigure(2,weight=1)
        self.check_b=ttk.Button(u,text='Check files',command=self.check); self.check_b.grid(row=0,column=0); self.remove_b=ttk.Button(u,text='Remove Bryblee',command=self.remove); self.remove_b.grid(row=0,column=1,padx=8)
        self.close_b=ttk.Button(u,text='Close',command=self.close); self.close_b.grid(row=0,column=3,padx=8); self.go=ttk.Button(u,text='Install',style='Big.TButton',command=self.install); self.go.grid(row=0,column=4)
        self.refresh(); root.update_idletasks(); w=max(680,root.winfo_reqwidth()); h=root.winfo_reqheight()+30; root.minsize(w,h); root.geometry(f'{w}x{h}+{max(0,(root.winfo_screenwidth()-w)//2)}+{max(0,(root.winfo_screenheight()-h)//3)}')
        self.pump(); self.game.add([d for d in I.games()]); self.profile.add(I.profiles())
        for r in (self.game,self.profile):
            if not r.items: r.say('Not found yet.')
        if search and not (self.game.items and self.profile.items): self.search()
    # ---- between the threads
    def post(self,f): self.q.put(f)
    def pump(self):
        try:
            while True: self.q.get_nowait()()
        except queue.Empty: pass
        self.root.after(40,self.pump)
    def broke(self,*a):
        note(); messagebox.showerror('Bryblee',f'Something went wrong that this program did not foresee:\n\n{a[1]!r}\n\nThe details are in {LOG}',parent=self.root)
    def refresh(self):
        ready=bool(self.game.good and self.profile.good) and not self.busy; on=lambda b,c:b.configure(state='normal' if c else 'disabled'); mine=getattr(self.profile,'found',None)=='ours' and self.profile.good
        on(self.go,ready); on(self.check_b,mine and not self.busy); on(self.remove_b,mine and not self.busy); on(self.search_b,not self.busy and not self.searching)
        n=getattr(self.game,'needs',None) if self.game.good else None; made=I.L.made(self.profile.good) if self.profile.good else None; on(self.own_b,ready and mine and n and not made); self.own_b.configure(text='Press Install first' if n and not mine and not made else 'Make it...')
        self.own_l.configure(text='Checked once your game and profile are chosen.' if not (self.game.good and self.profile.good) else f'Made: {short(made)}. Start the game with "{I.L.PLAY}".' if made else 'Not needed: your Longshot has the changes already.' if n is False else 'It can\'t be told if your Longshot needs it: its program was not found.' if n is None else ('Yours was made for an older Bryblee: it plays, but this one has more in it.' if n=='older' else 'Needed: the official Longshot can\'t play about half of the animations.')+('' if mine else ' Press Install first: it asks about this at the end.'),foreground=GREEN if made or n is False and self.profile.good else GREY)
        for r in (self.game,self.profile): on(r.button,not self.busy); r.box.configure(state='disabled' if self.busy else 'readonly')
        if not self.busy and not self.done:
            k=[n for r,n in ((self.game,'your game'),(self.profile,'your profile')) if not r.good]; wait=any(r.turn and r.value() and r.line['text']=='Checking ...' for r in (self.game,self.profile)); self.say('One moment: checking ...' if wait else 'Choose '+' and '.join(k)+' above.' if k else 'Everything is ready. Close the game if it is running, then press Install.')
    def say(self,t,colour=INK): self.status.configure(text=t,foreground=colour)
    # ---- the search through the drives
    def search(self):
        if self.searching: return
        self.searching=True; self.refresh(); self.search_l.configure(text='Looking through your drives (up to half a minute) ...')
        def work():
            try: I.walk(I.drives(),5,25,lambda:self.stop,lambda kind,d:self.post(lambda:(self.game if kind=='game' else self.profile).add([d])))
            except Exception: note()
            self.post(self.searched)
        threading.Thread(target=work,daemon=True).start()
    def searched(self):
        self.searching=False; miss=[n for r,n in ((self.game,'game'),(self.profile,'profile')) if not r.items]
        self.search_l.configure(text='Search done.' if not miss else f'Search done: no {" and no ".join(miss)} found. Use Browse.')
        for r in (self.game,self.profile):
            if not r.items: r.say('Not found. '+('Start the game from the Longshot launcher once, or use Browse.' if r is self.game else 'Use Browse to choose it.'),RED)
        self.refresh()
    # ---- the work
    def run(self,what,work,after):
        self.busy=True; self.done=False; self.stop=False; self.refresh(); self.say(what); self.bar.configure(value=0)
        def t():
            try: r=work(); self.post(lambda:self.ended(after,r,None))
            except Exception as x:
                if not isinstance(x,(BuildError,OSError)): note()
                e=x; self.post(lambda:self.ended(after,None,e))
        threading.Thread(target=t,daemon=True).start()
    def ended(self,after,r,x):
        self.busy=False; stopped,self.stop=self.stop,False; making,self.making=getattr(self,'making',False),False
        if x is None: after(r); return
        self.bar.configure(value=0)
        if isinstance(x,I.Foreign): self.refresh(); return self.foreign(x.where)
        self.done=True; self.refresh()
        if making and stopped: return self.say('Stopped. Bryblee is installed; the changed Longshot was not made, and yours was not touched.',INK)
        if making: self.say(str(x),RED) if isinstance(x,(BuildError,OSError)) else self.say(f'{x!r}\nThe details are in {LOG}',RED); return messagebox.showerror('Longshot for Bryblee was not made',str(x),parent=self.root)
        if isinstance(x,Stopped): return self.say('Stopped. Nothing was installed or changed.',INK)
        t=str(x) if isinstance(x,BuildError) else f'{x}\n(If it says access is denied: close the game and the launcher, then try again.)' if isinstance(x,OSError) else f'{x!r}\nThe details are in {LOG}'
        self.say('Not done: '+t,RED); messagebox.showerror('Bryblee was not installed',t,parent=self.root)
    def install(self):
        game,profile=self.game.good,self.profile.good; last=[0]
        def tick(n,total):
            if self.stop: raise Stopped('Stopped.')
            if time.monotonic()-last[0]>0.05 or n==total: last[0]=time.monotonic(); self.post(lambda:(self.bar.configure(maximum=total,value=n),self.say(f'Making the mod from your game: {n} of {total} files ...' if n else 'Starting ...')))
        self.run('Copying your saves ...',lambda:I.install(game,profile,say=lambda *a:None,tick=tick),self.installed)
    def installed(self,mod):
        self.done=True; self.bar.configure(value=self.bar['maximum']); self.profile.look(); self.refresh()
        if getattr(self.game,'needs',None) and not I.L.made(self.profile.good): return self.longshot(first=True)
        self.left()
    def left(self):
        made=I.L.made(self.profile.good or self.profile.value()); how=f'Start the game with "{I.L.PLAY}" on your desktop (not from the launcher). The first start builds the game, which takes a while.' if made else 'Start the game.'
        t='Bryblee is installed. One thing is left:\n\n1.  Open the Longshot launcher and go to Mods.\n2.  Choose Bryblee and press Enable.\n3.  '+how+'\n\nThe mod keeps its own saves: yours do not show while it is on, and are not changed.'
        self.say('Installed. Now open the Longshot launcher: Mods, Bryblee, Enable. '+('Then start it with "'+I.L.PLAY+'".' if made else 'Then start the game.'),GREEN); self.go.configure(text='Install again'); messagebox.showinfo('Bryblee is installed',t,parent=self.root)
    def longshot(self,first=False):
        game,profile=self.game.good,self.profile.good or self.profile.value()
        if not messagebox.askyesno('Make a changed Longshot?',('Bryblee is installed. One more thing:\n\n' if first else '')+I.L.warning(game),default='no',icon='warning',parent=self.root):
            self.done=True; self.refresh(); return self.say(('Bryblee is installed. Your Longshot is left as it is; "Make it..." above asks again.' if I.L.needs(game)=='older' else 'Bryblee is installed, but many creatures will not move as they should in the official Longshot. "Make it..." above asks again.') if first else 'Nothing was changed.',INK)
        def part(x): self.post(lambda:self.bar.configure(maximum=1000,value=int(1000*x)))
        self.making=True
        self.run('Longshot for Bryblee: starting ...',lambda:I.longshot(game,profile,say=lambda t:self.post(lambda:self.say(f'Longshot for Bryblee: {t} ...\nThis can take up to half an hour. You can go on using your PC.')),tick=part,stop=lambda:self.stop),self.longshot_made)
    def longshot_made(self,d): self.making=False; self.done=True; self.bar.configure(value=self.bar['maximum']); self.refresh(); self.left()
    def foreign(self,where):
        if messagebox.askyesno('There is already a Bryblee here',f'This profile has a Bryblee that this installer did not put there:\n\n{where}\n\nMove it out of the way and install this one? It is not deleted: it goes to the folder "bryblee-set-aside" in your profile.',default='no',icon='warning',parent=self.root):
            try: I.set_aside(self.profile.good,where)
            except OSError as x: return messagebox.showerror('Bryblee',f'It could not be moved: {x}\n\nClose the game and the launcher, then try again.',parent=self.root)
            return self.install()
        self.done=True; self.say('Nothing was changed.')
    def check(self):
        l=[]; p=self.profile.good
        def after(whole): self.done=True; self.refresh(); self.say(l[0],GREEN if whole else RED)
        self.run('Checking the installed files ...',lambda:I.check(os.path.join(p,'mods','bryblee'),l.append),after)
    def remove(self):
        p=self.profile.good
        if not messagebox.askyesno('Remove Bryblee?','Take Bryblee out of this profile? Your saves are left alone.'+(f'\n\nThe Longshot made for it goes too:\n{I.L.made(p)}' if I.L.made(p) else ''),default='no',parent=self.root): return
        def after(_): self.done=True; self.go.configure(text='Install'); self.profile.look(); self.refresh(); self.say('Bryblee is removed. Your saves were left alone.',GREEN)
        self.run('Removing ...',lambda:I.uninstall(p,lambda *a:None),after)
    def close(self):
        if self.busy:
            if not messagebox.askyesno('Stop?','Longshot for Bryblee is still being made. Stop? Your own Longshot is not touched.' if getattr(self,'making',False) else 'Bryblee is still being installed. Stop? Nothing will be changed.',default='no',parent=self.root) or not self.busy: return
            self.stop=True; self.say('Stopping ...'); return
        self.stop=True; self.root.destroy()
def selftest():
    """Does the window open, and is all there that the work needs? (Run on the finished .exe by make_installer.ps1.)"""
    root=tk.Tk(); w=Window(root,search=False); root.update(); assert w.art and w.go.winfo_ismapped()
    z=I.g.Zstd(); assert z.unpack(z.pack(b'Bryblee'*99))==b'Bryblee'*99 and I.B.load('romfs.json')['files'] and I.B.load('sounds.json') and I.L.hashlib.sha256(open(I.L.SOURCE,'rb').read()).hexdigest()==I.L.about()['sha256']
    import icons,io; from PIL import Image; b=icons.bc3(icons.np.full((8,8,4),200,'uint8')); assert abs(int(icons.dds(b,16,77)[0,0,0,3])-200)<2   # (what the Souls' pictures need)
    import concurrent.futures as cf,multiprocessing
    with cf.ProcessPoolExecutor(2,mp_context=multiprocessing.get_context('spawn')) as ex: assert list(ex.map(I.B.sha,[b'a',b'b']))==[I.B.sha(b'a'),I.B.sha(b'b')]
    root.destroy(); return 0
def main():
    if os.name=='nt':
        import ctypes
        try: ctypes.windll.shcore.SetProcessDpiAwareness(1); ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID('spyderweeb.bryblee.installer')
        except (AttributeError,OSError): pass
    try: root=tk.Tk()
    except tk.TclError as x: print(f'(No window here: {x})'); return I.main()
    Window(root); root.mainloop(); return 0
