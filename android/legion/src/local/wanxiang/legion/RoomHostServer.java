package local.wanxiang.legion;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;
import java.util.zip.GZIPOutputStream;

/** LAN transport only. The same authoritative JS room engine runs in a worker. */
public final class RoomHostServer implements AutoCloseable {
    public interface Dispatcher { void dispatch(String request); }
    private final ServerSocket server = new ServerSocket();
    private final Dispatcher dispatcher;
    private final ExecutorService workers = Executors.newFixedThreadPool(8);
    private final Map<String, CompletableFuture<String>> replies = new ConcurrentHashMap<>();
    private final Set<Socket> clients = ConcurrentHashMap.newKeySet();
    private volatile boolean closed;
    private DatagramSocket discovery;
    public RoomHostServer(Dispatcher dispatcher) throws IOException {
        this.dispatcher=dispatcher; server.setReuseAddress(true); server.bind(new InetSocketAddress("0.0.0.0",19727),64);
        Thread accept=new Thread(()->{while(!closed)try{Socket c=server.accept();c.setSoTimeout(10000);if(clients.size()>=64){c.close();continue;}clients.add(c);workers.execute(()->serve(c));}catch(IOException|RejectedExecutionException error){if(!closed)close();}},"wanxiang-room-host");accept.setDaemon(true);accept.start();
        try { discovery=new DatagramSocket(null);discovery.setReuseAddress(true);discovery.bind(new InetSocketAddress(19728));Thread scan=new Thread(()->{byte[] b=new byte[256];while(!closed)try{DatagramPacket p=new DatagramPacket(b,b.length);discovery.receive(p);if(!new String(p.getData(),0,p.getLength(),StandardCharsets.US_ASCII).equals("WX_DISCOVER_V1"))continue;byte[] out=info().toString().getBytes(StandardCharsets.UTF_8);discovery.send(new DatagramPacket(out,out.length,p.getAddress(),p.getPort()));}catch(IOException ignored){}},"wanxiang-discovery");scan.setDaemon(true);scan.start(); } catch(IOException unavailable){if(discovery!=null)discovery.close();discovery=null;}
    }
    public static JSONArray addresses(int port) {
        JSONArray list=new JSONArray();try{Enumeration<NetworkInterface> interfaces=NetworkInterface.getNetworkInterfaces();while(interfaces.hasMoreElements()){NetworkInterface ni=interfaces.nextElement();if(!ni.isUp()||ni.isLoopback())continue;for(InterfaceAddress a:ni.getInterfaceAddresses())if(a.getAddress() instanceof Inet4Address)list.put("http://"+a.getAddress().getHostAddress()+":"+port);}}catch(SocketException ignored){}return list;
    }
    public JSONObject info(){JSONObject o=new JSONObject();try{o.put("ok",true).put("protocol",1).put("port",19727).put("origin","http://127.0.0.1:19727").put("urls",addresses(19727)).put("name","安卓房主");}catch(JSONException impossible){}return o;}
    public static String discover(){JSONArray found=new JSONArray();Set<String> seen=new HashSet<>();try(DatagramSocket socket=new DatagramSocket()){socket.setBroadcast(true);socket.setSoTimeout(150);byte[] query="WX_DISCOVER_V1".getBytes(StandardCharsets.US_ASCII);Set<InetAddress> targets=new HashSet<>();targets.add(InetAddress.getByName("255.255.255.255"));Enumeration<NetworkInterface> interfaces=NetworkInterface.getNetworkInterfaces();while(interfaces.hasMoreElements())for(InterfaceAddress a:interfaces.nextElement().getInterfaceAddresses())if(a.getBroadcast()!=null)targets.add(a.getBroadcast());for(InetAddress target:targets)try{socket.send(new DatagramPacket(query,query.length,target,19728));}catch(IOException ignored){}long deadline=System.currentTimeMillis()+900;while(System.currentTimeMillis()<deadline)try{byte[] b=new byte[4096];DatagramPacket p=new DatagramPacket(b,b.length);socket.receive(p);JSONObject o=new JSONObject(new String(b,0,p.getLength(),StandardCharsets.UTF_8));if(o.optInt("protocol")!=1)continue;int port=o.optInt("port");if(port<1||port>65535)continue;String origin="http://"+p.getAddress().getHostAddress()+":"+port;if(seen.add(origin)){o.put("origin",origin);found.put(o);}}catch(SocketTimeoutException waiting){}catch(JSONException invalid){}}catch(IOException ignored){}return found.toString();}
    public void complete(String id,int status,String body){CompletableFuture<String> pending=replies.remove(id);if(pending!=null)pending.complete(status+"\n"+body);}
    private static String line(InputStream in)throws IOException{ByteArrayOutputStream b=new ByteArrayOutputStream();for(int i=0;i<8192;i++){int c=in.read();if(c<0)throw new EOFException();if(c=='\n')return b.toString("US-ASCII").replace("\r","");b.write(c);}throw new IOException("line too long");}
    private void serve(Socket client){String id=null;try(Socket owned=client;InputStream in=new BufferedInputStream(client.getInputStream());OutputStream out=new BufferedOutputStream(client.getOutputStream())){
        String[] request=line(in).split(" ");if(request.length!=3||!request[1].startsWith("/api/rts/")){send(out,404,"{\"ok\":false,\"reason\":\"接口不存在\"}",null);return;}
        Map<String,String> headers=new HashMap<>();int total=0;for(int i=0;i<100;i++){String h=line(in);if(h.isEmpty())break;total+=h.length();int colon=h.indexOf(':');if(colon<1||total>16384||i==99)throw new IOException("bad headers");String key=h.substring(0,colon).toLowerCase(Locale.ROOT);if(headers.put(key,h.substring(colon+1).trim())!=null)throw new IOException("duplicate header");}
        String origin=headers.get("origin"),host=headers.get("host");Set<String> hosts=new HashSet<>();hosts.add("127.0.0.1:19727");JSONArray urls=addresses(19727);for(int i=0;i<urls.length();i++)hosts.add(urls.optString(i).substring(7));
        if(!hosts.contains(host)||origin!=null&&!origin.equals("http://127.0.0.1:19726")&&!origin.equals("http://"+host)){send(out,403,"{\"ok\":false,\"reason\":\"来源不允许\"}",null);return;}
        if(request[0].equals("OPTIONS")){if(!"http://127.0.0.1:19726".equals(origin)||!Arrays.asList("GET","POST").contains(headers.get("access-control-request-method"))||!Arrays.asList("","content-type").contains(headers.getOrDefault("access-control-request-headers","").toLowerCase(Locale.ROOT))){send(out,403,"{}",null);return;}send(out,204,"",origin);return;}
        if(!Arrays.asList("GET","POST").contains(request[0])||headers.containsKey("transfer-encoding")){send(out,405,"{}",origin);return;}
        int length=Integer.parseInt(headers.getOrDefault("content-length","0"));if(length<0||length>32768){send(out,413,"{}",origin);return;}byte[] bytes=new byte[length];int offset=0;while(offset<length){int n=in.read(bytes,offset,length-offset);if(n<0)throw new EOFException();offset+=n;}
        JSONObject body=length>0?new JSONObject(new String(bytes,StandardCharsets.UTF_8)):new JSONObject();id=UUID.randomUUID().toString();CompletableFuture<String> response=new CompletableFuture<>();replies.put(id,response);
        JSONObject payload=new JSONObject().put("id",id).put("method",request[0]).put("path",request[1]).put("body",body);dispatcher.dispatch(payload.toString());String result=response.get(9,TimeUnit.SECONDS);int split=result.indexOf('\n');send(out,Integer.parseInt(result.substring(0,split)),result.substring(split+1),origin,headers.getOrDefault("accept-encoding","").matches("(?i).*\\bgzip\\b.*"));
    }catch(Exception ignored){}finally{clients.remove(client);if(id!=null)replies.remove(id);}}
    private static void send(OutputStream out,int status,String body,String origin)throws IOException{send(out,status,body,origin,false);}
    private static void send(OutputStream out,int status,String body,String origin,boolean acceptsGzip)throws IOException{byte[] bytes=body.getBytes(StandardCharsets.UTF_8);boolean gzip=acceptsGzip&&bytes.length>2048;if(gzip){ByteArrayOutputStream compressed=new ByteArrayOutputStream();try(GZIPOutputStream zip=new GZIPOutputStream(compressed)){zip.write(bytes);}bytes=compressed.toByteArray();}String h="HTTP/1.1 "+status+" Response\r\nConnection: close\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: "+bytes.length+"\r\n"+(gzip?"Content-Encoding: gzip\r\nVary: Accept-Encoding\r\n":"")+("http://127.0.0.1:19726".equals(origin)?"Access-Control-Allow-Origin: "+origin+"\r\nAccess-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Headers: content-type\r\nVary: Origin\r\n":"")+"\r\n";out.write(h.getBytes(StandardCharsets.US_ASCII));out.write(bytes);out.flush();}
    @Override public void close(){if(closed)return;closed=true;try{server.close();}catch(IOException ignored){}if(discovery!=null)discovery.close();for(Socket c:clients)try{c.close();}catch(IOException ignored){}workers.shutdownNow();for(CompletableFuture<String> f:replies.values())f.complete("503\n{\"ok\":false,\"reason\":\"房主已关闭\"}");replies.clear();}
}
